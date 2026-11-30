import mongoose from "mongoose";
import PaymentContext from "./payment.context.js";
import PaymentStore from "./store/payment.store.js";
import providerRegistry from "./providers/provider.registry.js";
import { validateInitiatePayment, validateCallback, validateQuery } from "./payment.validators.js";
import PaymentEventFactory from "./payment.events.js"; 
import paymentEventBus from "./payment.event.bus.js"; 
import { PAYMENT_EVENTS, PAYMENT_STATUS, PAYMENT_PROVIDER } from "./payment.constants.js";
import PaymentIntent from "../models/PaymentIntent.js";
import { shouldProcessCallback } from '../modules/publicGiving/publicGiving.logic.js';

const canUseTransactions = () => {
  const topology = mongoose.connection?.client?.topology;
  return topology?.description?.type === "ReplicaSetWithPrimary" || topology?.description?.type === "Sharded";
};

const withSession = async (fn) => {
  const useTx = canUseTransactions();
  console.log(`MongoDB ${useTx? 'ReplicaSet' : 'Standalone'} detected. ${useTx? 'Using' : 'Retrying without'} transactions`);

  const session = useTx? await mongoose.startSession() : null;
  if (session) session.startTransaction();

  try {
    const result = await fn(session);
    if (session) await session.commitTransaction();
    return result;
  } catch (error) {
    if (session) await session.abortTransaction();
    throw error;
  } finally {
    if (session) session.endSession();
  }
};

const queryCache = new Map();

class PaymentService {
    async initiate(payload) {
        return withSession(async (session) => {
            const normalizedPayload = validateInitiatePayment(payload);
            // Preserve idempotency through the immutable PaymentContext. The
            // store uses this to prevent duplicate STK/cash requests.
            normalizedPayload.metadata = {
                ...(normalizedPayload.metadata || {}),
                idempotencyKey: normalizedPayload.idempotencyKey
            };
            const context = new PaymentContext(normalizedPayload);
            
            const providerName = context.provider.name;
            const provider = providerRegistry.get(providerName);
            
            const { intent, payment } = await PaymentStore.createBoth(context, session);
            
            const providerResponse = await provider.initiate(context, session);

            // Providers like "manual" (cash) settle synchronously - there's no
            // external gateway and no callback will ever arrive, so mark the
            // intent/payment COMPLETED right away instead of stranding them in
            // PROCESSING forever.
            const finalStatus = providerResponse.immediate
                ? PAYMENT_STATUS.COMPLETED
                : PAYMENT_STATUS.PROCESSING;

            intent.provider_request_id = providerResponse.checkoutRequestId;
            intent.status = finalStatus;
            if (finalStatus === PAYMENT_STATUS.COMPLETED) intent.completed_at = new Date();
            await intent.save({ session });

            payment.provider_payment_id = providerResponse.checkoutRequestId;
            payment.status = finalStatus;
            if (finalStatus === PAYMENT_STATUS.COMPLETED) payment.completed_at = new Date();
            await payment.save({ session });

            const eventType = finalStatus === PAYMENT_STATUS.COMPLETED
                ? PAYMENT_EVENTS.COMPLETED
                : PAYMENT_EVENTS.INITIATED;

            // COMPLETED here is what triggers FinanceEngine to post the GL entries;
            // INITIATED is audit-only for payments still awaiting a provider callback.
            // Awaited (emitAsync, not emit) so that for providers that settle
            // synchronously (cash), the ledger/obligation update has actually
            // landed by the time this call returns to the caller.
            await paymentEventBus.emitAsync(eventType, PaymentEventFactory.create(eventType, {
                payment: { ...payment.toObject(), productType: context.type }, // FIX: attach productType
                provider: providerName,
                actor: { userId: context.actorId },
                participant: { memberId: context.participantId, phoneNumber: context.phoneNumber },
                obligation: { id: context.obligationId },
                ownerId: context.ownerId,
                ownerType: context.ownerType,
                metadata: {
                    ...(payment.metadata || {}),
                    productType: context.type,
                    chamaId: context.chamaId,
                    owner_id: context.ownerId,
                    owner_type: context.ownerType
                }
            }, providerResponse));

            return { 
                success: true, 
                paymentId: payment._id,
                paymentIntentId: intent._id,
                reference: context.reference,
                checkoutRequestId: providerResponse.checkoutRequestId,
                phoneNumber: context.phoneNumber,
                providerResponse 
            };
        });
    }

    async handleCallback(rawBody) {
        return this.processCallback({ provider: PAYMENT_PROVIDER.MPESA, rawBody });
    }

    async processCallback({ provider, paymentId, rawBody, success, status, providerData, metadata }) {
        return withSession(async (session) => {
            let callback;
            let intent;

            if (rawBody) {
                const providerService = providerRegistry.get(provider);
                callback = providerService.processCallback(rawBody);
                
                intent = await PaymentIntent.findOne({ 
                    provider_request_id: callback.checkoutRequestId 
                }).session(session);

                if (!intent && callback.checkoutRequestId) {
                    await new Promise(r => setTimeout(r, 300));
                    intent = await PaymentIntent.findOne({ 
                        provider_request_id: callback.checkoutRequestId 
                    }).session(session);
                }
            } else {
                intent = await PaymentIntent.findById(paymentId).session(session);
                callback = {
                    checkoutRequestId: intent?.provider_request_id,
                    status: status,
                    reason: providerData?.ResultDesc,
                    raw: providerData,
                    provider
                }
            }
            
            if (!intent) {
                console.warn(`[payment.service] No PaymentIntent found for ${callback?.checkoutRequestId || paymentId}`);
                return { success: false, skipped: true, reason: 'PaymentIntent not found' };
            }

            const targetStatus = String(callback.status || PAYMENT_STATUS.FAILED).toLowerCase();

            if (!shouldProcessCallback(intent.status, callback.status || status)) {
                return { success: intent.status === PAYMENT_STATUS.COMPLETED, duplicate: true, intent };
            }

            // ------------------------------------------------------
            // AMOUNT RECONCILIATION
            // ------------------------------------------------------
            //
            // The callback tells us what was ACTUALLY paid; the intent
            // records what we ASKED for. These were never compared, so
            // a callback reporting a different figure would settle the
            // intent as fully paid regardless - a member prompted for
            // 5,000 who paid 1 would have had their obligation cleared
            // in full.
            //
            // A mismatch is not necessarily an attack (a partial
            // payment is a real M-Pesa behaviour), so this doesn't
            // discard the money. It refuses to auto-settle, records
            // both figures, and leaves the intent for a human - the
            // same posture the C2B path takes for unmatched payments.
            if (targetStatus === PAYMENT_STATUS.COMPLETED && callback.amount != null) {
                const paidAmount = Number(callback.amount);
                const expectedAmount = Number(intent.amount);

                // Tolerate sub-cent float noise only; anything larger is
                // a genuine discrepancy.
                const mismatched =
                    Number.isFinite(paidAmount) &&
                    Number.isFinite(expectedAmount) &&
                    Math.abs(paidAmount - expectedAmount) > 0.01;

                if (mismatched) {
                    console.error(
                        `[payment.service] AMOUNT MISMATCH on intent ${intent._id}: ` +
                        `requested ${expectedAmount}, callback reported ${paidAmount}`
                    );

                    intent.status = PAYMENT_STATUS.FAILED;
                    intent.completed_at = null;
                    intent.failed_at = new Date();
                    intent.failure_reason =
                        `Amount mismatch: requested ${expectedAmount}, received ${paidAmount}. ` +
                        'Held for manual reconciliation.';
                    intent.provider_response = callback.raw;
                    await intent.save({ session });

                    return {
                        success: false,
                        amountMismatch: true,
                        expectedAmount,
                        paidAmount,
                        intent,
                    };
                }
            }

            intent.status = targetStatus;
            intent.provider_response = callback.raw;
            if (targetStatus === PAYMENT_STATUS.COMPLETED) {
                intent.completed_at = new Date();
                intent.failure_reason = null;
                intent.failed_at = null;
            } else {
                // FIX: this was never persisted on the intent, only on the
                // ContributionPayment - so GET /payments/:id/status (which reads
                // the intent) always returned failure_reason: null and the modal
                // fell back to a generic "prompt not completed" message even when
                // M-Pesa told us exactly why (insufficient balance, user cancelled,
                // PIN timeout, etc).
                intent.completed_at = null;
                intent.failure_reason = callback.reason || null;
                intent.failed_at = new Date();
            }
            await intent.save({ session });

            let payment = null;
            let eventType = PAYMENT_EVENTS.FAILED;

            if (callback.status === PAYMENT_STATUS.COMPLETED) {
                payment = await PaymentStore.markCompletedByIntentId(intent._id, callback, session);
                eventType = PAYMENT_EVENTS.COMPLETED;
            } else if (callback.status === PAYMENT_STATUS.CANCELLED) {
                payment = await PaymentStore.markCancelledByIntentId(intent._id, callback.reason, session);
                eventType = PAYMENT_EVENTS.CANCELLED;
            } else {
                payment = await PaymentStore.markFailedByIntentId(intent._id, callback.reason, session);
                eventType = PAYMENT_EVENTS.FAILED;
            }

            if (payment) {
                const event = PaymentEventFactory.create(eventType, {
                    payment: { ...payment.toObject(), productType: intent.type }, // FIX: attach productType for FinanceEngine
                    provider: callback.provider,
                    actor: { userId: payment.created_by },
                    participant: { 
                      memberId: payment.participant_id, 
                      phoneNumber: payment.payment_instrument?.phone_number 
                    },
                    obligation: { id: payment.obligation_id },
                    ownerId: intent.owner_id,
                    ownerType: intent.owner_type,
                    metadata: {
                        ...(intent.metadata || {}),
                        productType: intent.type,
                        chamaId: intent.owner_id,
                        owner_id: intent.owner_id,
                        owner_type: intent.owner_type
                    }
                }, callback.raw);
                await paymentEventBus.emitAsync(eventType, event);
            }

            return { success: callback.status === PAYMENT_STATUS.COMPLETED, payment, status: callback.status };
        });
    }

    async query(payload) {
        validateQuery(payload);
        const cacheKey = payload.paymentId || payload.checkoutRequestId;
        const cached = queryCache.get(cacheKey);
        if (cached && Date.now() - cached.ts < 10000) return cached.data;

        const provider = providerRegistry.get(payload.provider);
        let attempts = 0;
        while (attempts < 3) {
            try {
                const result = await provider.query(payload);
                queryCache.set(cacheKey, { data: result, ts: Date.now() });
                return result;
            } catch (error) {
                if (error?.statusCode === 429 || error?.message?.includes('socket hang up')) {
                    const delay = 5000 * (attempts + 1);
                    console.warn(`[payment.service] Query throttled. Retrying in ${delay}ms`);
                    await new Promise(r => setTimeout(r, delay));
                    attempts++;
                    continue;
                }
                throw error;
            }
        }
        throw new Error("M-Pesa API rate limit reached. Please wait before retrying.");
    }

    async cancel(paymentId, reason) { 
      return PaymentStore.markCancelled(paymentId, reason);
    }
    
    async fail(paymentId, reason) { 
      return PaymentStore.markFailed(paymentId, reason);
    }
}

export default new PaymentService();
