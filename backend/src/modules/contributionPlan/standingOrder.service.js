import mongoose from 'mongoose';

import StandingOrder, { STANDING_ORDER_FREQUENCIES } from '../../models/StandingOrder.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import User from '../../models/User.js';
import AppError from '../../utils/AppError.js';
import mpesaService from '../../payment/providers/mpesa/mpesa.service.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';

// ======================================================================
// STANDING ORDERS (Ratiba) — recurring M-Pesa contributions
// ======================================================================
//
// A member opts in once; Safaricom then debits their wallet on the chosen
// frequency and the C2B callback attributes each payment automatically
// because we register AccountReference = "<phone>-<joinCode>", the same
// format matchBillRefNumber() already parses.
//
// Daraja's Ratiba API is asynchronous-ish: registration returns an
// acknowledgement, not a per-debit ledger. We store the raw response and
// mark the order 'active' on acceptance; individual debits still flow
// through the normal C2B path where they are matched and receipted.
// ======================================================================

const darajaDate = (date = new Date()) => {
  // Daraja wants YYYYMMDDHHmmss in Nairobi time (UTC+3, no DST).
  const nairobi = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return nairobi.toISOString().replace(/[-:T.Z]/g, '').substring(0, 14);
};

const buildAccountReference = ({ phone, joinCode }) => {
  // "2547XXXXXXXX-ABC123" is exactly 20 chars — Daraja's AccountReference
  // limit — and matchBillRefNumber splits on '-' to recover both halves.
  const ref = `${phone}-${joinCode || ''}`.replace(/-$/, '');
  if (ref.length > 20) throw new AppError('Account reference too long for M-Pesa standing order', 500);
  return ref;
};

const getLiveOrder = (chamaId, membershipId) =>
  StandingOrder.findOne({
    chama_id: chamaId,
    membership_id: membershipId,
    status: { $in: ['pending', 'active'] },
  });

/**
 * Member opts their own membership into a Ratiba standing order.
 * req.chama / req.membership are attached by requireChamaMember.
 */
export const optInStandingOrder = async ({ req, amount, frequency = 'Monthly', remarks }) => {
  const { chama, membership, user } = req;

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new AppError('Standing order amount must be greater than zero', 400);
  }
  if (!Number.isInteger(numericAmount)) {
    throw new AppError('Standing order amount must be a whole number of KES', 400);
  }
  const freq = String(frequency || 'Monthly');
  if (!STANDING_ORDER_FREQUENCIES.includes(freq)) {
    throw new AppError(`Frequency must be one of: ${STANDING_ORDER_FREQUENCIES.join(', ')}`, 400);
  }

  const memberUser = await User.findById(membership.user_id).select('phone name').lean();
  if (!memberUser?.phone) {
    throw new AppError('Your account has no phone number on file — add one before setting up a standing order', 400);
  }

  let phone;
  try {
    phone = mpesaService.normalizePhoneNumber(memberUser.phone);
  } catch {
    throw new AppError('The phone number on your account is not a valid M-Pesa number', 400);
  }

  const existing = await getLiveOrder(chama._id, membership._id);
  if (existing) {
    throw new AppError('A standing order is already active for this membership — cancel it before changing the amount or frequency', 409);
  }

  const accountReference = buildAccountReference({ phone, joinCode: chama.join_code });
  const startDate = darajaDate();

  const order = await StandingOrder.create({
    chama_id: chama._id,
    membership_id: membership._id,
    user_id: membership.user_id,
    subscriber_msisdn: phone,
    amount: mongoose.Types.Decimal128.fromString(String(numericAmount)),
    frequency: freq,
    account_reference: accountReference,
    start_date: startDate,
    status: 'pending',
    initiated_by: user?._id || membership.user_id,
  });

  try {
    const result = await mpesaService.registerStandingOrder({
      subscriberMsisdn: phone,
      amount: numericAmount,
      frequency: freq,
      startDate,
      accountReference,
      remarks: remarks ? String(remarks).substring(0, 100) : `Chama ${chama.name || ''} contribution`.substring(0, 100),
    });
    order.status = 'active';
    order.daraja_response = result?.rawResponse || result || null;
  } catch (error) {
    order.status = 'failed';
    order.failure_reason = error?.message || 'Daraja rejected the standing order registration';
  }
  await order.save();

  await createAuditLog({
    actorUserId: user?._id || membership.user_id,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId: chama._id,
    action: order.status === 'active' ? AUDIT_ACTIONS.STANDING_ORDER_ACTIVATED : AUDIT_ACTIONS.STANDING_ORDER_FAILED,
    resourceType: 'StandingOrder',
    resourceId: order._id,
    metadata: { amount: numericAmount, frequency: freq, subscriber_msisdn: phone },
  }).catch(() => {});

  if (order.status !== 'active') {
    throw new AppError(`Could not activate the standing order: ${order.failure_reason}`, 502);
  }

  return order;
};

/** Member (or an official on their behalf) cancels the live standing order. */
export const cancelStandingOrderForMember = async ({ req, membershipId = null }) => {
  const { chama, user } = req;
  const membership = membershipId
    ? await ChamaMembership.findOne({ _id: membershipId, chama_id: chama._id }).lean()
    : req.membership;
  if (!membership) throw new AppError('Membership not found in this chama', 404);

  // Non-self cancellation is restricted to officials.
  if (String(membership.user_id) !== String(user?._id)) {
    const role = req.membership?.role;
    if (!['treasurer', 'chairperson', 'secretary'].includes(role)) {
      throw new AppError('Only the member or a treasurer/chairperson/secretary can cancel a standing order', 403);
    }
  }

  const order = await getLiveOrder(chama._id, membership._id);
  if (!order) throw new AppError('No active standing order found for this member', 404);

  try {
    await mpesaService.cancelStandingOrder({
      subscriberMsisdn: order.subscriber_msisdn,
      remarks: `Cancel chama ${chama.name || ''} standing order`.substring(0, 100),
    });
    order.status = 'cancelled';
    order.cancelled_by = user?._id || null;
    order.cancelled_at = new Date();
  } catch (error) {
    throw new AppError(`M-Pesa could not cancel the standing order: ${error?.message || error}`, 502);
  }
  await order.save();

  await createAuditLog({
    actorUserId: user?._id || membership.user_id,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId: chama._id,
    action: AUDIT_ACTIONS.STANDING_ORDER_CANCELLED,
    resourceType: 'StandingOrder',
    resourceId: order._id,
    metadata: { membership_id: membership._id, subscriber_msisdn: order.subscriber_msisdn },
  }).catch(() => {});

  return order;
};

/** Treasurer view: every standing order in the chama. */
export const listStandingOrders = async ({ chamaId, status = null }) => {
  const filter = { chama_id: chamaId };
  if (status && ['pending', 'active', 'cancelled', 'failed'].includes(status)) filter.status = status;
  return StandingOrder.find(filter)
    .sort({ createdAt: -1 })
    .populate('user_id', 'name phone')
    .lean();
};

/** Member view: their own order in this chama. */
export const getMyStandingOrder = async ({ chamaId, userId }) => {
  const membership = await ChamaMembership.findOne({ chama_id: chamaId, user_id: userId, status: 'active' }).lean();
  if (!membership) return null;
  return StandingOrder.findOne({ chama_id: chamaId, membership_id: membership._id }).sort({ createdAt: -1 }).lean();
};
