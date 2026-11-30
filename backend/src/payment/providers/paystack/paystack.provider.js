/**
 * ============================================================================
 * PAYSTACK CARD PAYMENT PROVIDER
 * ============================================================================
 * Card payments (Visa/Mastercard) via Paystack — the practical card-acceptance
 * route for Kenya (Stripe doesn't support KE merchants). Money settles to the
 * platform's Paystack balance, then to the linked Kenyan bank account.
 *
 * Flow: initiate() → Paystack /transaction/initialize → returns
 * authorization_url the frontend redirects to. Paystack POSTs charge.success
 * to our webhook → processCallback() verifies HMAC-SHA512 signature →
 * PaymentService marks the intent completed.
 *
 * Env: PAYSTACK_SECRET_KEY, PAYSTACK_PUBLIC_KEY, PAYSTACK_BASE_URL
 * (defaults to https://api.paystack.co)
 * ============================================================================
 */

import crypto from 'node:crypto';
import { PAYMENT_PROVIDER } from '../../payment.constants.js';

const BASE_URL = process.env.PAYSTACK_BASE_URL || 'https://api.paystack.co';
const SECRET = () => process.env.PAYSTACK_SECRET_KEY;

class PaystackProvider {
  name = PAYMENT_PROVIDER.PAYSTACK;

  _headers() {
    if (!SECRET()) throw new Error('PaystackProvider: PAYSTACK_SECRET_KEY is not configured');
    return { Authorization: `Bearer ${SECRET()}`, 'Content-Type': 'application/json' };
  }

  async initiate(context) {
    // context: { reference, amount (KES), currency, ownerType, ownerId, actorId, metadata, email?, phone? }
    const amountKobo = Math.round(Number(context.amount) * 100); // Paystack expects lowest currency unit
    const res = await fetch(`${BASE_URL}/transaction/initialize`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify({
        email: context.email || context.actorEmail || context.metadata?.customerEmail || `user-${context.actorId}@chamamanager.app`,
        amount: amountKobo,
        currency: context.currency || 'KES',
        reference: context.reference,
        callback_url: context.callbackUrl || context.metadata?.callbackUrl || undefined,
        metadata: {
          owner_type: context.ownerType,
          owner_id: String(context.ownerId),
          payment_type: context.paymentType,
          custom_fields: context.metadata || [],
        },
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.status) {
      throw new Error(`PaystackProvider: initialize failed — ${json.message || res.status}`);
    }
    return {
      checkoutRequestId: context.reference,
      merchantRequestId: json.data.reference,
      // Frontend redirects the user here to enter card details.
      authorizationUrl: json.data.authorization_url,
      accessCode: json.data.access_code,
      rawResponse: json.data,
    };
  }

  /**
   * Verify a webhook payload's signature. Paystack signs with
   * HMAC-SHA512(rawBody, secret_key) in the x-paystack-signature header.
   */
  verifyWebhook(rawBody, signature) {
    if (!SECRET() || !signature) return false;
    const expected = crypto.createHmac('sha512', SECRET()).update(rawBody).digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
    } catch {
      return false;
    }
  }

  /**
   * Parse the webhook body into the shape PaymentService.processCallback
   * expects. Only charge.success / charge.failed matter.
   */
  processCallback(rawBody) {
    const body = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
    if (body?.event !== 'charge.success') {
      return { checkoutRequestId: body?.data?.reference, success: false, status: 'failed', providerData: body };
    }
    const d = body.data || {};
    return {
      checkoutRequestId: d.reference,
      success: d.status === 'success',
      status: d.status === 'success' ? 'completed' : 'failed',
      providerData: d,
      metadata: d.metadata || {},
    };
  }

  /** Server-side verify — authoritative status check (webhooks can be missed). */
  async query(reference) {
    const res = await fetch(`${BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: this._headers(),
    });
    const json = await res.json();
    if (!res.ok || !json.status) {
      return { status: 'pending', reason: json.message || 'verify failed', rawResponse: json };
    }
    const d = json.data || {};
    return {
      status: d.status === 'success' ? 'completed' : d.status === 'failed' ? 'failed' : 'pending',
      reason: d.gateway_response || null,
      rawResponse: d,
    };
  }

  async cancel(reference) {
    // Paystack has no cancel API — the checkout session expires on its own.
    return { status: 'cancelled', reference };
  }

  async refund(reference, amount) {
    // Refunds require the transaction id (not reference) — look it up first.
    const verify = await this.query(reference);
    const transactionId = verify.rawResponse?.id;
    if (!transactionId) throw new Error('PaystackProvider: cannot refund — transaction id not found');
    const res = await fetch(`${BASE_URL}/refund`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify({ transaction: transactionId, amount: amount ? Math.round(Number(amount) * 100) : undefined }),
    });
    const json = await res.json();
    if (!res.ok || !json.status) {
      throw new Error(`PaystackProvider: refund failed — ${json.message || res.status}`);
    }
    return { refunded: true, rawResponse: json.data };
  }

  getMetadata() {
    return { name: this.name, displayName: 'Card (Paystack)', version: '1.0.0' };
  }
}

export default new PaystackProvider();
