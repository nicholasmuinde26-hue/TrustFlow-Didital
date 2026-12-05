import {
  otpSendLimiter,
  otpVerifyLimiter,
  authLimiter,
} from '../../middleware/rateLimit.middleware.js';
import express from 'express';

import {
  sendOtpController,
  verifyOtpController,
  refreshTokenController,
  registerController,
  loginController,
  getMeController,
  updateMeController,
  getOtpChannelsController,
  completeProfileController,
  createAuthHandoffController,
  redeemAuthHandoffController,
  googleSignInController,
} from './auth.controller.js';
import { requireRegistrationOpen } from '../../services/platformSettings.service.js';
import { validate } from '../../middleware/validate.middleware.js';
import {
  sendOtpSchema,
  verifyOtpSchema,
  registerSchema,
  loginSchema,
  refreshSchema,
  googleSignInSchema,
  authHandoffSchema,
  completeProfileSchema,
} from '../../middleware/validation.schemas.js';

import { protect } from '../../middleware/auth.middleware.js';

const router = express.Router();

// ========================================
// PUBLIC ROUTES
// ========================================

/**
 * @route   GET /api/auth/otp-channels?phone=07XXXXXXXX
 * @desc    List which OTP delivery channels (sms/email/whatsapp) are
 *          available for a given phone number, for the channel picker UI
 * @access  Public
 */
// Enumerable: tells a caller whether an account exists and which

// channels it has, so it gets the same budget as a send.

router.get('/otp-channels', otpSendLimiter, getOtpChannelsController);

/**
 * @route   POST /api/auth/send-otp
 * @desc    Request a standalone OTP for phone authentication, delivered
 *          via the caller's chosen channel: { phone, channel? }
 *          channel: 'sms' | 'email' | 'whatsapp' (defaults to 'sms')
 * @access  Public
 */
// Rate limited: each send costs a real SMS and spams the recipient's

// phone, so this is abusable against third parties, not just against us.

router.post('/send-otp', otpSendLimiter, validate({ body: sendOtpSchema }), sendOtpController);

/**
 * @route   POST /api/auth/verify-otp
 * @desc    Verify 6-digit OTP code & issue short-lived Access + Refresh Tokens
 * @access  Public (Final step for register, login, & standalone OTP)
 */
// The brute-force surface. Counts failures only, so a legitimate typo

// doesn't burn a user's budget. Complements the per-code attempt cap in

// auth.service.js.

router.post('/verify-otp', otpVerifyLimiter, validate({ body: verifyOtpSchema }), verifyOtpController);

/**
 * @route   POST /api/auth/refresh
 * @desc    Exchange a valid Refresh Token for a new short-lived Access Token
 * @access  Public
 */
router.post('/refresh', authLimiter, validate({ body: refreshSchema }), refreshTokenController);

/**
 * @route   POST /api/auth/register
 * @desc    Validate registration details & send security OTP code (Step 1 of 2)
 * @access  Public
 */
router.post('/register', authLimiter, requireRegistrationOpen, validate({ body: registerSchema }), registerController);

/**
 * @route   POST /api/auth/login
 * @desc    Verify phone & password, then send security OTP code (Step 1 of 2)
 * @access  Public
 */
router.post('/login', authLimiter, validate({ body: loginSchema }), loginController);

/**
 * @route   POST /api/auth/google
 * @desc    Verify a Google ID token. Existing accounts get tokens
 *          directly; new emails get { status: 'needs_registration' }
 *          so the client can prefill the normal register flow.
 * @access  Public
 */
router.post('/google', authLimiter, validate({ body: googleSignInSchema }), googleSignInController);

// Cross-app session handoff. Codes are one-time, expire after 60 seconds,
// and are redeemed for a fresh session by the destination app.
router.post('/handoff', protect, authLimiter, createAuthHandoffController);
router.post('/handoff/redeem', authLimiter, validate({ body: authHandoffSchema }), redeemAuthHandoffController);

// ========================================
// PROTECTED ROUTES
// ========================================

/**
 * @route   GET /api/auth/me
 * @desc    Fetch authenticated user profile details
 * @access  Private (Requires valid Bearer Access Token)
 */
router.get('/me', protect, getMeController);

/**
 * @route   PATCH /api/auth/me
 * @desc    Update own profile: name, phone, email, id_number, avatar_url
 * @access  Private (Requires valid Bearer Access Token)
 */
router.patch('/me', protect, updateMeController);

/**
 * @route   POST /api/auth/complete-profile
 * @desc    Phone-first sign-up step 2: set name, birth year and intent
 *          on the verified account. Idempotent.
 * @access  Private
 */
router.post('/complete-profile', protect, validate({ body: completeProfileSchema }), completeProfileController);

// ========================================
// TRUSTED DEVICES (verification L1)
// ========================================
//
// Devices are bound implicitly when a client passes `deviceId` on
// login/verify-otp; these endpoints list and revoke them. Revoking a
// device does not kill sessions directly — tokensValidAfter handles
// that — but it drops the account below L1 until a device is re-bound.

import {
  listDevicesController,
  revokeDeviceController,
} from '../verification/verification.controller.js';

router.get('/devices', protect, listDevicesController);
router.delete('/devices/:deviceId', protect, revokeDeviceController);

export default router;