import { z } from "zod";

/**
 * Request body schemas for the highest-risk endpoints: auth, loan money
 * movement, withdrawals and manual payments. Services keep their domain
 * validation (phone formats, balances, policies) — these schemas only
 * guarantee shape and strip undeclared fields.
 */

const otpChannel = z.enum(["sms", "email", "whatsapp"]).optional();

// ----------------------------------------
// AUTH
// ----------------------------------------

export const sendOtpSchema = z
  .object({
    phone: z.string().max(32).optional(),
    email: z.string().email().max(254).optional(),
    identifier: z.string().max(254).optional(),
    channel: otpChannel,
  })
  .refine((v) => v.phone || v.email || v.identifier, {
    message: "phone, email or identifier is required",
  });

export const verifyOtpSchema = z
  .object({
    phone: z.string().max(32).optional(),
    email: z.string().email().max(254).optional(),
    identifier: z.string().max(254).optional(),
    // SMS autofill can paste surrounding text ("Your code is 123456…") —
    // strip non-digits so the code still verifies instead of 400ing.
    otpCode: z.preprocess(
      (v) => (typeof v === 'string' ? v.replace(/\D/g, '') : v),
      z.string().min(4).max(10)
    ),
    channel: otpChannel,
    // Trusted-device binding (verification L1): clients send a stable
    // opaque device id; it is bound only after the OTP proves the phone.
    deviceId: z.string().max(200).optional(),
    devicePlatform: z.enum(['ios', 'android', 'web', 'ussd', 'unknown']).optional(),
    deviceLabel: z.string().max(120).optional(),
  })
  .refine((v) => v.phone || v.email || v.identifier, {
    message: "phone, email or identifier is required",
  });

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(9).max(20),
  // Optional: sign-up is phone + OTP first; a password can be added later.
  password: z.string().min(8).max(128).optional(),
  // Birth year feeds the age band (junior/adult) — no exact DOB needed.
  birthYear: z.coerce.number().int().min(1900).max(new Date().getFullYear()).optional(),
  email: z.string().email().max(254).optional(),
  channel: otpChannel,
});

export const loginSchema = z
  .object({
    phone: z.string().max(32).optional(),
    email: z.string().email().max(254).optional(),
    identifier: z.string().max(254).optional(),
    password: z.string().min(1).max(128),
    channel: otpChannel,
  })
  .refine((v) => v.phone || v.email || v.identifier, {
    message: "phone, email or identifier is required",
  });

export const refreshSchema = z.object({
  refreshToken: z.string().min(10).max(4096),
});

export const googleSignInSchema = z.object({
  idToken: z.string().min(10).max(8192),
  deviceId: z.string().max(200).optional(),
  devicePlatform: z.enum(['ios', 'android', 'web', 'ussd', 'unknown']).optional(),
  deviceLabel: z.string().max(120).optional(),
});

export const completeProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  birthYear: z.coerce.number().int().min(1900).max(new Date().getFullYear()).optional(),
  intent: z.enum(['invited', 'join', 'create', 'personal', 'business']).optional(),
});

export const authHandoffSchema = z.object({
  code: z.string().min(10).max(512),
});

// ----------------------------------------
// LOANS
// ----------------------------------------

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "must be a valid id");

export const applyLoanSchema = z.object({
  amount: z.coerce.number().positive().max(100_000_000),
  purpose: z.string().trim().min(3).max(500),
  loan_type: z.enum(["standard", "emergency", "topup", "group"]).optional(),
  parent_loan_id: objectId.optional(),
  repayment_period_months: z.coerce.number().int().min(1).max(120).optional(),
  repayment_frequency: z.enum(["weekly", "monthly"]).optional(),
  disbursement_method: z.enum(["mpesa", "wallet", "bank", "cash"]).optional(),
  disbursement_account: z.unknown().optional(),
  phone_number: z.string().max(20).optional(),
  guarantors: z
    .array(
      z.object({
        membership_id: objectId,
        guaranteed_amount: z.coerce.number().positive().optional(),
      })
    )
    .max(10)
    .optional(),
}).passthrough(); // service reads additional policy-driven fields; shape-check the critical ones

export const loanDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().max(1000).optional(),
  versionToken: z.string().max(100).optional(),
});

export const confirmDisbursementSchema = z.object({
  disbursement_method: z.enum(["mpesa", "wallet", "bank", "cash"]).optional(),
  external_reference: z.string().max(120).optional(),
});

export const stkRepaymentSchema = z.object({
  amount: z.coerce.number().positive().max(100_000_000),
  phone_number: z.string().trim().min(9).max(20),
});

export const walletRepaymentSchema = z.object({
  amount: z.coerce.number().positive().max(100_000_000),
  wallet_pin: z.string().regex(/^\d{4,6}$/).optional(),
  walletPin: z.string().regex(/^\d{4,6}$/).optional(),
}).refine((v) => v.wallet_pin || v.walletPin, {
  message: "wallet PIN is required",
});

export const manualRepaymentSchema = z.object({
  amount: z.coerce.number().positive().max(100_000_000),
  external_reference: z.string().max(120).optional(),
});

// ----------------------------------------
// WITHDRAWALS
// ----------------------------------------

export const requestWithdrawalSchema = z.object({
  contributionPlanId: objectId, // service requires it — a savings plan must be named
  contribution_plan_id: objectId.optional(),
  amount: z.coerce.number().positive().max(100_000_000),
  reason: z.string().trim().max(500).optional(),
  memberId: objectId.optional(),
});

export const decideWithdrawalSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().max(1000).optional(),
});

export const settleWithdrawalSchema = z.object({
  disbursement_method: z.enum(["mpesa", "bank", "cash", "wallet"]),
  external_reference: z.string().max(120).optional(),
});

export const cancelWithdrawalSchema = z.object({
  reason: z.string().max(500).optional(),
});

// ----------------------------------------
// MEMBER WALLET (personal float)
// ----------------------------------------

const walletPin = z.string().regex(/^\d{4,6}$/, "PIN must be 4-6 digits");

export const walletDepositSchema = z.object({
  amount: z.coerce.number().positive().max(10_000_000),
  phoneNumber: z.string().max(20).optional(),
  pin: walletPin,
  provider: z.enum(["mpesa", "paystack"]).optional(),
  callbackUrl: z.string().url().max(2048).optional(),
});

export const walletWithdrawalSchema = z.object({
  amount: z.coerce.number().positive().max(10_000_000),
  phoneNumber: z.string().trim().min(9).max(20),
  pin: walletPin,
});

export const walletPinSchema = z.object({
  pin: walletPin,
});

export const walletPinChangeSchema = z.object({
  currentPin: walletPin,
  newPin: walletPin,
});

export const profitWalletWithdrawSchema = z.object({
  amount: z.coerce.number().positive().max(10_000_000),
  phoneNumber: z.string().trim().min(9).max(20).optional(),
});
