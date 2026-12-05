import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import env from '../config/env.js';

// env.js already guarantees real secrets: it refuses to boot outside
// development without JWT_ACCESS_SECRET/JWT_REFRESH_SECRET, and in
// development it generates throwaway random ones per process. No literal
// fallback belongs here — a published secret in source is worse than a
// boot failure.
const JWT_ACCESS_SECRET = env.jwtAccessSecret;
const JWT_REFRESH_SECRET = env.jwtRefreshSecret;

const ACCESS_EXPIRES_IN = env?.jwtAccessExpiresIn || '15m';
const REFRESH_EXPIRES_IN = env?.jwtRefreshExpiresIn || '7d';

const DEFAULT_OTP_LENGTH = Number(env?.otpLength) || 6;
const OTP_EXPIRES_IN_MINUTES = Number(env?.otpExpiresInMinutes) || 5;

// ========================================
// ACCESS & REFRESH TOKENS
// ========================================

/**
 * Generates a short-lived access token for API requests (default: 15 minutes)
 */
export const generateAccessToken = (userId, extraClaims = {}) => {
  return jwt.sign(
    { id: userId, ...extraClaims },
    JWT_ACCESS_SECRET,
    { expiresIn: ACCESS_EXPIRES_IN }
  );
};

/**
 * Generates a long-lived refresh token for renewing access tokens (default: 7 days)
 */
export const generateRefreshToken = (userId) => {
  return jwt.sign(
    { id: userId },
    JWT_REFRESH_SECRET,
    { expiresIn: REFRESH_EXPIRES_IN }
  );
};

export const verifyAccessToken = (token) => {
  return jwt.verify(token, JWT_ACCESS_SECRET);
};

export const verifyRefreshToken = (token) => {
  return jwt.verify(token, JWT_REFRESH_SECRET);
};

// ========================================
// OTP HELPERS
// ========================================

/**
 * Generates a cryptographically secure numeric OTP code (default: 6 digits)
 */
export const generateOtpCode = (length = DEFAULT_OTP_LENGTH) => {
  const targetLength = Number(length) || 6;
  const digits = '0123456789';
  let otp = '';
  const randomBytes = crypto.randomBytes(targetLength);

  for (let i = 0; i < targetLength; i++) {
    otp += digits[randomBytes[i] % 10];
  }

  return otp;
};

/**
 * Generates a short-lived signed JWT specifically for temporary OTP verification state
 */
export const generateOtpToken = (payload) => {
  return jwt.sign(
    payload,
    JWT_ACCESS_SECRET,
    { expiresIn: `${OTP_EXPIRES_IN_MINUTES}m` }
  );
};

export const verifyOtpToken = (token) => {
  return jwt.verify(token, JWT_ACCESS_SECRET);
};

// Deliberately separate from the ordinary login token: this proves the
// administrator re-entered their password immediately before a control-plane
// mutation. It is short-lived and scoped so it cannot authorize normal APIs.
export const generateAdminStepUpToken = (userId) => jwt.sign(
  { id: userId, type: 'admin_step_up' },
  JWT_ACCESS_SECRET,
  { expiresIn: '5m' }
);

// Short-lived, read-only "view as user" token issued to an admin who passed
// step-up. The `purpose` claim is what auth.middleware uses to block writes.
export const generateImpersonationToken = (userId, adminUserId) => jwt.sign(
  { id: userId, purpose: 'impersonation', impersonatedBy: adminUserId },
  JWT_ACCESS_SECRET,
  { expiresIn: '15m' }
);

// ========================================
// BACKWARD COMPATIBILITY ALIASES
// ========================================

export const generateToken = generateAccessToken;
export const verifyToken = verifyAccessToken;
