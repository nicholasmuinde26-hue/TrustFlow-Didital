import User from '../../models/User.js';
import AppError from '../../utils/AppError.js';
import { generateAccessToken, generateRefreshToken, generateToken } from '../../utils/jwt.js';

const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const FETCH_TIMEOUT_MS = 8000;

/**
 * Client IDs allowed to mint tokens for this app (web + android + ios).
 * Comma-separated in env: GOOGLE_CLIENT_IDS="id1,id2".
 * The id_token's `aud` must match one of them.
 */
function allowedAudiences() {
  return String(process.env.GOOGLE_CLIENT_IDS || process.env.GOOGLE_CLIENT_ID || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function verifyGoogleIdToken(idToken) {
  if (typeof idToken !== 'string' || idToken.length < 20 || idToken.length > 8192) {
    throw new AppError('Invalid Google credential', 401);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let info;
  try {
    const res = await fetch(`${GOOGLE_TOKENINFO_URL}?id_token=${encodeURIComponent(idToken)}`, {
      signal: controller.signal,
    });
    info = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new AppError('Google sign-in could not be verified', 401);
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Google sign-in could not be verified', 401);
  } finally {
    clearTimeout(timer);
  }

  const audiences = allowedAudiences();
  if (audiences.length === 0) {
    throw new AppError('Google sign-in is not configured on this server', 503);
  }
  if (!audiences.includes(info.aud)) {
    throw new AppError('Google sign-in audience mismatch', 401);
  }
  if (info.iss !== 'accounts.google.com' && info.iss !== 'https://accounts.google.com') {
    throw new AppError('Invalid Google issuer', 401);
  }
  if (info.email_verified !== 'true' && info.email_verified !== true) {
    throw new AppError('Your Google email is not verified', 403);
  }
  if (!info.email) {
    throw new AppError('Google account has no email address', 400);
  }

  return {
    email: String(info.email).toLowerCase(),
    name: String(info.name || '').trim(),
    googleId: String(info.sub || ''),
    picture: String(info.picture || ''),
  };
}

const issueTokens = async (user) => {
  const tokenGen = generateAccessToken || generateToken;
  const accessToken = tokenGen(user._id);
  const refreshToken = generateRefreshToken(user._id);
  user.refreshToken = refreshToken;
  await user.save();
  return { accessToken, refreshToken };
};

/**
 * Verify a Google ID token.
 *  - Existing account (matched by email) → tokens, straight into the app.
 *  - New email → { needsRegistration, profile } so the client can prefill
 *    the normal register form (phone + password are still required — phone
 *    is needed for M-Pesa payouts and OTP security).
 */
export async function signInWithGoogle({ idToken, context }) {
  const profile = await verifyGoogleIdToken(idToken);

  let user = await User.findOne({ email: profile.email }).select('+refreshToken');

  if (user) {
    if (user.status === 'suspended' || user.status === 'inactive') {
      throw new AppError('This account cannot sign in right now', 403);
    }
    // Keep profile fields fresh from Google.
    if (!user.name && profile.name) user.name = profile.name;
    if (profile.picture && !user.avatar_url) user.avatar_url = profile.picture;
    const { accessToken, refreshToken } = await issueTokens(user);
    return {
      status: 'authenticated',
      accessToken,
      refreshToken,
      user: user.toObject(),
    };
  }

  // Unknown email → let the client finish registration with phone+password.
  return {
    status: 'needs_registration',
    profile: { name: profile.name, email: profile.email },
  };
}

export default { signInWithGoogle };
