import express from 'express';
import paymentService from '../../payment/payment.service.js';
import paystackProvider from '../../payment/providers/paystack/paystack.provider.js';

const router = express.Router();

// Paystack webhook — raw body required for HMAC-SHA512 signature check.
// Register in Paystack dashboard: https://<host>/api/v1/payments/paystack/webhook
router.post(
  '/webhook',
  express.raw({ type: '*/*', limit: '1mb' }),
  async (req, res) => {
    try {
      const signature = req.headers['x-paystack-signature'];
      const rawBody = req.body?.toString?.('utf8') || '';

      if (!paystackProvider.verifyWebhook(rawBody, signature)) {
        return res.status(401).json({ success: false, message: 'Invalid signature' });
      }

      // Parse to filter irrelevant events cheaply, then hand the raw body
      // to the payment engine which re-parses via provider.processCallback.
      const event = JSON.parse(rawBody);
      if (!['charge.success', 'charge.failed', 'refund.processed', 'refund.failed'].includes(event?.event)) {
        return res.status(200).json({ success: true, ignored: event?.event });
      }

      const result = await paymentService.processCallback({
        provider: 'paystack',
        rawBody,
      });
      return res.status(200).json({ success: true, ...result });
    } catch (err) {
      console.error('[paystack.webhook]', err.message);
      // Always 200 to Paystack on handler errors? No — 500 so Paystack retries.
      return res.status(500).json({ success: false, message: 'Webhook processing failed' });
    }
  }
);

export default router;
