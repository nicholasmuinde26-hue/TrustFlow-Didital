import {
  sendOtp,
  verifyOtp,
  refreshAccessToken,
  registerUser,
  loginUser,
  getCurrentUser,
  updateCurrentUser,
  completeProfile,
  getOtpChannelsForPhone,
  createAuthHandoff,
  redeemAuthHandoff,
} from './auth.service.js';
import { signInWithGoogle } from './googleAuth.service.js';
import { bindDevice } from '../verification/verification.service.js';

import AppError from '../../utils/AppError.js';
import { PROFILE_UPDATE_FIELDS } from '../../utils/Userprofile.js';

const requestContext = (req) => ({
  ip: req.ip || req.socket?.remoteAddress,
  userAgent: req.get('user-agent'),
  // Clients may provide a stable, non-sensitive device identifier. It is
  // telemetry only; authentication never depends on this value.
  deviceId: req.get('x-device-id') || undefined,
});

// Bind the caller's device for verification L1. Called only after the
// second factor proved the account (OTP verify / Google sign-in), so a
// stolen session alone can't bind new hardware. Best-effort: a bad
// device id must never fail the login itself.
const maybeBindDevice = async (req, userId) => {
  const deviceId = req.body?.deviceId || req.get('x-device-id');
  if (!deviceId || !userId) return;
  try {
    const ua = String(req.get('user-agent') || '').toLowerCase();
    const platform =
      req.body?.devicePlatform ||
      (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ios') ? 'ios'
        : ua.includes('android') ? 'android'
        : 'web');
    await bindDevice(userId, {
      deviceId,
      platform,
      label: req.body?.deviceLabel || '',
    });
  } catch {
    // invalid/duplicate device ids are ignored — login still succeeds
  }
};

// ========================================
// REQUEST OTP (USER-CHOSEN CHANNEL: SMS / EMAIL / WHATSAPP)
// ========================================

export const sendOtpController = async (req, res, next) => {
  try {
    const { phone, email, identifier, channel } = req.body;

    const result = await sendOtp({ phone, email, identifier, channel });

    res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// LIST AVAILABLE OTP CHANNELS FOR A PHONE / EMAIL IDENTIFIER
// ========================================

export const getOtpChannelsController = async (req, res, next) => {
  try {
    const { phone, email, identifier } = req.query;

    const result = await getOtpChannelsForPhone({ phone, email, identifier });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// VERIFY OTP (COMPLETES AUTH & ISSUES TOKENS)
// ========================================

export const verifyOtpController = async (req, res, next) => {
  try {
    const { phone, email, identifier, otpCode } = req.body;

    const result = await verifyOtp({ phone, email, identifier, otpCode, context: requestContext(req) });

    await maybeBindDevice(req, result?.user?._id || result?.user?.id);

    res.status(200).json({
      success: true,
      message: 'OTP verification successful',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// REFRESH ACCESS TOKEN
// ========================================

export const refreshTokenController = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    const result = await refreshAccessToken(refreshToken);

    res.status(200).json({
      success: true,
      message: 'Access token refreshed successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// REGISTER USER (PASSWORD + REQUIRES OTP)
// ========================================

export const registerController = async (req, res, next) => {
  try {
    // ----------------------------------------
    // Only accept public registration fields
    // ----------------------------------------
    const { name, phone, password, email, channel } = req.body;

    // ----------------------------------------
    // Register User (Creates unverified user & sends OTP via chosen channel)
    // ----------------------------------------
    const result = await registerUser({
      name,
      phone,
      password,
      email,
      channel,
    });

    res.status(201).json({
      success: true,
      message: result.message || 'Registration initiated. OTP code sent.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// LOGIN USER (PASSWORD + REQUIRES OTP)
// ========================================

export const loginController = async (req, res, next) => {
  try {
    const { phone, email, identifier, password, channel } = req.body;

    // ----------------------------------------
    // Verify Password & Trigger OTP via chosen channel
    // ----------------------------------------
    const result = await loginUser({
      phone,
      email,
      identifier,
      password,
      channel,
      context: requestContext(req),
    });

    res.status(200).json({
      success: true,
      message: result.message || 'Password verified. Security OTP code sent.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// GET CURRENT USER
// ========================================

export const getMeController = async (req, res, next) => {
  try {
    // auth.middleware.js attaches authenticated user ID to req.user._id
    const user = await getCurrentUser(req.user._id);

    res.status(200).json({
      success: true,
      data: {
        user,
      },
    });
  } catch (error) {
    next(error);
  }
};

// ========================================
// UPDATE CURRENT USER PROFILE
// ========================================

export const updateMeController = async (req, res, next) => {
  try {
    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body)
    ) {
      throw new AppError('Request body is required', 400);
    }

    const receivedFields = Object.keys(req.body);
    const unexpectedFields = receivedFields.filter(
      (field) => !PROFILE_UPDATE_FIELDS.includes(field)
    );

    if (unexpectedFields.length > 0) {
      throw new AppError(
        `Unexpected field(s): ${unexpectedFields.join(', ')}`,
        400
      );
    }

    const user = await updateCurrentUser(req.user._id, req.body);

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: {
        user,
      },
    });
  } catch (error) {
    next(error);
  }
};


// ========================================
// COMPLETE PROFILE (phone-first sign-up, step 2)
// ========================================

export const completeProfileController = async (req, res, next) => {
  try {
    const user = await completeProfile(req.user._id, req.body || {});
    res.status(200).json({
      success: true,
      message: 'Profile completed',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};

export const createAuthHandoffController = async (req, res, next) => {
  try {
    const result = await createAuthHandoff(req.user._id);
    res.status(201).json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const redeemAuthHandoffController = async (req, res, next) => {
  try {
    const result = await redeemAuthHandoff(req.body?.code);
    res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

// ========================================
// GOOGLE SIGN-IN
// ========================================

export const googleSignInController = async (req, res, next) => {
  try {
    const { idToken } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      throw new AppError('Google idToken is required', 400);
    }
    const result = await signInWithGoogle({ idToken, context: requestContext(req) });
    await maybeBindDevice(req, result?.user?._id || result?.user?.id);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};
