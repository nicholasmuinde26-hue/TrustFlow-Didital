import crypto from 'crypto';

import dotenv from 'dotenv';

dotenv.config();

// ========================================
// ENVIRONMENT — PRODUCTION BY DEFAULT
// ========================================
//
// This used to default to 'development', which meant an unset NODE_ENV
// on a live server silently unlocked every development affordance at
// once: hardcoded JWT secrets, '123456' accepted as a universal OTP,
// and the real OTP echoed back in the send-otp response. Forgetting to
// set one variable was enough to leave the deployment wide open.
//
// The safe default is the strict one. Development now has to be opted
// into explicitly (NODE_ENV=development), which is easy to do locally
// and impossible to do by accident in production.
const nodeEnv = process.env.NODE_ENV || 'production';
const isProduction = nodeEnv === 'production';

const jwtAccessSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;

// Fail fast and loudly at boot rather than issuing tokens signed with a
// secret that is published in this repository. A process that won't
// start is a visible problem; a process signing tokens with
// 'dev-access-secret-change-in-prod' is an invisible one.
if (!jwtAccessSecret || !jwtRefreshSecret) {
  if (nodeEnv !== 'development') {
    throw new Error(
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET are required. ' +
        'Set them in the environment, or set NODE_ENV=development for local work.'
    );
  }
  console.warn(
    '[env] No JWT secrets set — using throwaway development secrets. ' +
      'Tokens issued now are not secure and will not survive a restart.'
  );
}

// Regenerated per process in development, so even the fallback isn't a
// fixed value an attacker could look up in source control.
const devOnlySecret = (label) =>
  `dev-${label}-${crypto.randomBytes(32).toString('hex')}`;

const env = {
  nodeEnv,
  isProduction,
  isDevelopment: nodeEnv === 'development',

  // ========================================
  // DEMO OTP AUTOFILL — off by default, everywhere.
  // ========================================
  // Must be explicitly set to the string 'true' in the deployment's own
  // env vars (Render/Railway/etc dashboard) to do anything. It is NOT
  // tied to NODE_ENV, so it stays off in a normal production deploy by
  // default, and stays off in local dev unless you also opt in there.
  // When on, OTP is still randomly generated and still actually
  // verified server-side exactly as normal, and is still actually
  // delivered over email/WhatsApp — this only additionally echoes the
  // real code back in the send-otp response so the login/register
  // pages can fill it in for you instead of you typing it. Turn this
  // off (unset the var, or set it to anything other than 'true') the
  // moment the live demo is over.
  // Explicit opt-in for controlled demos. When enabled, the real OTP is
  // included in the API response so the frontend can autofill it.
  //
  // Hard rule: this echoes the second factor back to the client, so it
  // must never be reachable on a real production deploy. Outside
  // production it only needs DEMO_OTP_AUTOFILL=true. On a production
  // NODE_ENV (e.g. a hosted demo box) it additionally requires
  // DEMO_INSECURE_OK=true — an explicit acknowledgement that this
  // deployment is a demo, not live. If real users ever share the
  // deployment, leave both unset.
  demoOtpAutofill:
    process.env.DEMO_OTP_AUTOFILL === 'true' &&
    (nodeEnv !== 'production' || process.env.DEMO_INSECURE_OK === 'true'),

  port: Number(process.env.PORT) || 5000,
  givingPort: Number(process.env.GIVING_PORT) || 5002,

  mongoUri: process.env.MONGO_URI,

  // Super Admin identifier
  // No hardcoded fallback. This address is auto-promoted to
  // super_admin on OTP verification (see auth.service.js), so baking a
  // personal address into source meant anyone who could register it —
  // or who read this file — got the keys to every deployment built
  // from this codebase. Unset means no auto-promotion happens at all.
  superAdminEmail: process.env.SUPER_ADMIN_EMAIL || null,

  // Short-lived Access Token (15 minutes default)
  jwtAccessSecret: jwtAccessSecret || devOnlySecret('access'),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',

  // Long-lived Refresh Token (7 days default)
  jwtRefreshSecret: jwtRefreshSecret || devOnlySecret('refresh'),
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  // OTP Configuration
  otpExpiresInMinutes: Number(process.env.OTP_EXPIRES_IN_MINUTES) || 10,
  otpLength: Number(process.env.OTP_LENGTH) || 6,

  // How many wrong codes a single pending OTP tolerates before it is
  // burned and a fresh one must be requested. Without a cap, a 6-digit
  // code is a 1,000,000-guess space that an attacker can exhaust in
  // minutes against an endpoint with no rate limit.
  otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS) || 5,

  // HMAC key for hashing government ID numbers at verification
  // step-up (UserVerification.identity.idHash). Set a real secret in
  // production so hashes are stable across restarts and can't be
  // reversed by dictionary attack on 8-9 digit Kenyan IDs.
  verificationIdSecret:
    process.env.VERIFICATION_ID_SECRET || devOnlySecret('id-hash'),

  // ID step-up provider: 'stub' (dev/test), 'none' (disabled — the
  // default in production until a vendor like Smile Identity is
  // contracted), or a registered vendor name.
  identityProvider:
    process.env.IDENTITY_PROVIDER || (nodeEnv === 'development' ? 'stub' : 'none'),

  // Shared secret vendors use to sign identity-check webhooks.
  identityWebhookSecret:
    process.env.IDENTITY_WEBHOOK_SECRET || devOnlySecret('identity-webhook'),

  // Minimum seconds between ID verification attempts per account.
  identityAttemptCooldownSeconds:
    Number(process.env.IDENTITY_ATTEMPT_COOLDOWN_SECONDS) || 60,

  // Public base URL of THIS API (e.g. https://api.example.com) — used to
  // build vendor callback/webhook URLs. Falls back to appUrl when unset.
  publicApiUrl: process.env.PUBLIC_API_URL || null,

  // Network-risk provider for SIM-swap / number-age signals:
  // 'stub' (dev/test), 'none' (disabled — default in production until
  // e.g. the Safaricom IMSI API application is approved), or a
  // registered vendor name.
  riskProvider:
    process.env.RISK_PROVIDER || (nodeEnv === 'development' ? 'stub' : 'none'),

  // Minimum days between network-risk checks per phone number — these
  // signals change slowly and each real check may cost money.
  riskCheckIntervalDays: Number(process.env.RISK_CHECK_INTERVAL_DAYS) || 7,

  // Max vouch attestations one member can create per rolling 30 days —
  // the anti-abuse cap on the L2 "vouched" level.
  vouchMonthlyCap: Number(process.env.VOUCH_MONTHLY_CAP) || 10,

  // Junior (under-18) payout ceiling in KES — minors may receive group
  // payouts only up to this amount per round.
  juniorPayoutCap: Number(process.env.JUNIOR_PAYOUT_CAP) || 5000,

  // Default channel used when the client doesn't specify one ('sms' | 'email' | 'whatsapp')
  otpDefaultChannel: process.env.OTP_DEFAULT_CHANNEL || 'sms',

  // ========================================
  // Public URL of the web app, used for links in email/SMS notifications
  // (falls back to the first allowed CORS origin).
  appUrl: process.env.APP_URL || (process.env.CORS_ALLOWED_ORIGINS || '').split(',')[0].trim() || null,

  // CORS
  // ========================================
  // Comma-separated list of exact origins permitted to call the API
  // with credentials. Replaces `origin: true`, which reflected whatever
  // Origin the caller sent and, combined with credentials: true, let
  // any website on the internet make authenticated cross-origin calls
  // on behalf of a logged-in user.
  corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  // Origins of the standalone marketplace site(s), separate from the app CORS list.
  marketplaceAllowedOrigins: (process.env.MARKETPLACE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  givingAllowedOrigins: (process.env.GIVING_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  // Public URL of ChamaManager, used for links back to merchant workspaces.
  chamamanagerUrl: (process.env.CHAMAMANAGER_URL || '').replace(/\/+$/, ''),
  // ========================================
  // M-PESA
  // ========================================
  mpesa: {
    shortCode: process.env.MPESA_SHORTCODE,
    // High-entropy secret embedded in the C2B callback URLs registered
    // with Safaricom. Generate with: openssl rand -hex 32
    c2bWebhookSecret: process.env.M_PESA_C2B_WEBHOOK_SECRET,
  },

  // ========================================
  // AFRICA'S TALKING (SMS)
  // ========================================
  africasTalking: {
    apiKey: process.env.AT_API_KEY,
    username: process.env.AT_USERNAME,
    // Registered alphanumeric sender ID or short code. Optional - AT
    // falls back to a shared shortcode when unset.
    senderId: process.env.AT_SENDER_ID || null,
    // Sandbox uses a different host and the username 'sandbox'.
    baseUrl:
      process.env.AT_BASE_URL ||
      (process.env.AT_USERNAME === 'sandbox'
        ? 'https://api.sandbox.africastalking.com/version1'
        : 'https://api.africastalking.com/version1'),
  },

  // ========================================
  // SMTP (EMAIL OTP DELIVERY)
  // ========================================
  // Two supported setups, tried in this order by email.service.js:
  //   1. Gmail app-password login  -> EMAIL_USER + EMAIL_PASS
  //      (no domain/DNS verification needed - sends via Gmail's own servers)
  //   2. Generic SMTP host/port    -> SMTP_HOST + SMTP_USER + SMTP_PASS
  //      (e.g. Resend's SMTP relay, which DOES require a verified sending domain)
  // ========================================
  smtp: {
    // Gmail app-password credentials (preferred - already verified working)
    gmailUser: process.env.EMAIL_USER,
    gmailPass: process.env.EMAIL_PASS,

    // Generic SMTP host fallback
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true', // true for port 465, false for other ports
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,

    fromName: process.env.SMTP_FROM_NAME || 'VeriCircle Pro',
    fromEmail:
      process.env.SMTP_FROM_EMAIL || process.env.EMAIL_USER || process.env.SMTP_USER,

    // Resend HTTP API key - preferred path (see email.service.js)
    resendApiKey: process.env.RESEND_API_KEY,
    // Only used once a domain is verified in Resend; until then the
    // service falls back to Resend's sandbox sender automatically.
    resendFromEmail: process.env.RESEND_FROM_EMAIL,
  },

  // ========================================
  // WHATSAPP (META CLOUD API OTP DELIVERY)
  // ========================================
  whatsapp: {
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v20.0',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    // Name of the pre-approved WhatsApp message template used to deliver the OTP.
    // Meta requires OTP messages sent outside a 24h user-initiated session to use
    // an approved "authentication" template - free-form text will be rejected.
    templateName: process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'otp_verification',
    templateLanguage: process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en_US',
    // Utility template for alerts/approvals/reminders: two body variables ({{1}} headline, {{2}} detail).
    alertTemplateName: process.env.WHATSAPP_ALERT_TEMPLATE_NAME || null,
    alertTemplateLanguage: process.env.WHATSAPP_ALERT_TEMPLATE_LANG || null,
  },
};

export default env;
