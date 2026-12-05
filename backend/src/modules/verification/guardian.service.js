import mongoose from 'mongoose';
import GuardianLink from '../../models/GuardianLink.js';
import User from '../../models/User.js';
import PersonalTrustScore from '../../models/PersonalTrustScore.js';
import AppError from '../../utils/AppError.js';
import env from '../../config/env.js';
import { formatPhone, isValidKenyanPhone } from '../../utils/phone.js';
import { generateOtpCode } from '../../utils/jwt.js';
import { hashOtp, otpMatches } from '../auth/auth.service.js';
import { deliverOtp } from '../../services/notifications/otpDelivery.service.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';
import { getAgeBand, getMyVerification } from './verification.service.js';
import { getSummary } from '../personal/personal.service.js';

// ========================================
// GUARDIAN CONSENT — Junior (under-18) accounts
// ========================================
//
// Flow:
//   1. Minor calls POST /me/guardian/invite {guardianPhone}
//      → pending GuardianLink + OTP sent to the guardian's phone
//   2. Guardian (must have their own account) calls
//      POST /me/guardian/consent {guardianPhone, otpCode}
//      → OTP proves they control that number → link goes 'active'
//   3. Guardian can GET /me/guardian/links (both views),
//      GET /me/guardian/links/:id/activity (minor's totals only),
//      POST /me/guardian/links/:id/revoke
//
// Kenyan data-protection rules require parental consent for children's
// data — this is the consent record. Get legal review before launch.
// ========================================

const OTP_TTL_MINUTES = () => env?.otpExpiresInMinutes || 5;
const MAX_OTP_ATTEMPTS = () => env?.otpMaxAttempts || 5;

const audit = async ({ action, actorUserId, resourceId, before = null, after = null }) => {
  try {
    await createAuditLog({
      actorUserId,
      scopeType: AUDIT_SCOPE_TYPES.USER,
      action,
      resourceType: 'GuardianLink',
      resourceId,
      before,
      after,
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', event: 'guardian_audit_failed', action, error: err.message }));
  }
};

// ========================================
// INVITE — minor nominates their guardian
// ========================================

export const inviteGuardian = async (minorUserId, { guardianPhone }) => {
  const band = await getAgeBand(minorUserId);
  if (band !== 'minor') {
    throw new AppError('Only Junior accounts need a guardian link', 400);
  }

  let phone;
  try {
    phone = formatPhone(String(guardianPhone || ''));
  } catch {
    throw new AppError('Enter a valid Kenyan phone number for the guardian', 400);
  }
  if (!isValidKenyanPhone(phone)) {
    throw new AppError('Enter a valid Kenyan phone number for the guardian', 400);
  }

  const guardian = await User.findOne({ phone }).select('_id name phone isPhoneVerified birth_year').lean();
  if (!guardian) {
    throw new AppError('Your guardian needs a VeriCircle account first — ask them to sign up, then try again', 404);
  }
  if (String(guardian._id) === String(minorUserId)) {
    throw new AppError('You cannot be your own guardian', 400);
  }
  const guardianBand = await getAgeBand(guardian._id);
  if (guardianBand === 'minor') {
    throw new AppError('Your guardian must be 18 or older', 400);
  }

  // One live link per minor — refresh the pending one or reactivate flow.
  const existing = await GuardianLink.findOne({
    minorUserId,
    status: { $in: ['pending', 'active'] },
  });
  if (existing?.status === 'active') {
    throw new AppError('A guardian is already linked to this account', 409);
  }

  const otpCode = generateOtpCode(6);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES() * 60 * 1000);

  const link = existing || new GuardianLink({ minorUserId });
  link.guardianUserId = guardian._id;
  link.guardianPhone = phone;
  link.status = 'pending';
  link.otpCodeHash = hashOtp(otpCode);
  link.otpExpiresAt = expiresAt;
  link.otpAttempts = 0;
  link.consentAt = null;
  await link.save();

  // Deliver the consent OTP to the guardian's phone. deliverOtp takes a
  // user-shaped object — the guardian's account supplies email fallback.
  try {
    await deliverOtp({
      channel: 'sms',
      user: { phone: guardian.phone, email: guardian.email || null, name: guardian.name },
      otpCode,
      expiryMinutes: OTP_TTL_MINUTES(),
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', event: 'guardian_otp_delivery_failed', error: err.message }));
    // Don't fail the invite — the guardian can request a resend via consent.
  }

  await audit({
    action: 'GUARDIAN_INVITED',
    actorUserId: minorUserId,
    resourceId: link._id,
    after: { guardianUserId: guardian._id, guardianPhone: phone },
  });

  const minor = await User.findById(minorUserId).select('name').lean();
  return {
    linkId: link._id,
    guardianName: guardian.name,
    status: 'pending',
    message: `We sent a consent code to ${guardian.name || 'your guardian'}. They enter it in the app to approve.`,
    minorName: minor?.name || '',
  };
};

// ========================================
// CONSENT — guardian approves via OTP
// ========================================

export const consentGuardian = async (guardianUserId, { linkId, guardianPhone, otpCode }) => {
  // linkId disambiguates when the guardian has pending requests from more
  // than one minor; guardianPhone is the fallback lookup.
  let link = null;
  if (linkId) {
    if (!mongoose.Types.ObjectId.isValid(linkId)) throw new AppError('Invalid link ID', 400);
    link = await GuardianLink.findOne({ _id: linkId, guardianUserId, status: 'pending' });
  } else {
    let phone;
    try {
      phone = formatPhone(String(guardianPhone || ''));
    } catch {
      throw new AppError('Enter a valid Kenyan phone number', 400);
    }
    link = await GuardianLink.findOne({
      guardianUserId,
      guardianPhone: phone,
      status: 'pending',
    }).sort({ createdAt: -1 });
  }

  if (!link) {
    throw new AppError('No pending guardian request for that number', 404);
  }
  if (!link.otpExpiresAt || link.otpExpiresAt < new Date()) {
    throw new AppError('That consent code expired — ask them to resend the invite', 400);
  }
  if ((link.otpAttempts || 0) >= MAX_OTP_ATTEMPTS()) {
    throw new AppError('Too many incorrect attempts — ask them to resend the invite', 429);
  }
  if (!otpMatches(String(otpCode || ''), link.otpCodeHash)) {
    link.otpAttempts = (link.otpAttempts || 0) + 1;
    await link.save();
    throw new AppError('Incorrect consent code', 400);
  }

  link.status = 'active';
  link.consentAt = new Date();
  link.otpCodeHash = null;
  link.otpExpiresAt = null;
  link.otpAttempts = 0;
  await link.save();

  await audit({
    action: 'GUARDIAN_CONSENT_GIVEN',
    actorUserId: guardianUserId,
    resourceId: link._id,
    after: { minorUserId: link.minorUserId, consentAt: link.consentAt },
  });

  const minor = await User.findById(link.minorUserId).select('name').lean();
  return {
    linkId: link._id,
    minorName: minor?.name || 'the junior member',
    status: 'active',
    message: `You are now guardian for ${minor?.name || 'the junior member'}.`,
  };
};

// ========================================
// LINKS — both directions + revoke
// ========================================

export const listGuardianLinks = async (userId) => {
  const [asMinor, asGuardian] = await Promise.all([
    GuardianLink.find({ minorUserId: userId }).sort({ createdAt: -1 }).lean(),
    GuardianLink.find({ guardianUserId: userId }).sort({ createdAt: -1 }).lean(),
  ]);

  const nameOf = async (ids) => {
    const users = await User.find({ _id: { $in: ids } }).select('name').lean();
    return Object.fromEntries(users.map((u) => [String(u._id), u.name]));
  };
  const minorIds = [...asGuardian.map((l) => l.minorUserId), ...asMinor.map((l) => l.guardianUserId)];
  const names = await nameOf(minorIds);

  const shape = (l, direction) => ({
    _id: l._id,
    status: l.status,
    direction, // 'i_am_minor' | 'i_am_guardian'
    otherName: names[String(direction === 'i_am_minor' ? l.guardianUserId : l.minorUserId)] || 'Member',
    guardianPhone: l.guardianPhone, // minor sees who they invited; guardian sees their own number
    consentAt: l.consentAt,
    createdAt: l.createdAt,
  });

  return {
    asMinor: asMinor.map((l) => shape(l, 'i_am_minor')),
    asGuardian: asGuardian.map((l) => shape(l, 'i_am_guardian')),
  };
};

export const revokeGuardianLink = async (userId, linkId) => {
  if (!mongoose.Types.ObjectId.isValid(linkId)) throw new AppError('Invalid link ID', 400);
  const link = await GuardianLink.findById(linkId);
  if (!link) throw new AppError('Link not found', 404);

  const isMinor = String(link.minorUserId) === String(userId);
  const isGuardian = String(link.guardianUserId) === String(userId);
  if (!isMinor && !isGuardian) throw new AppError('Not found', 404);
  if (link.status === 'revoked') throw new AppError('Link already revoked', 409);

  link.status = 'revoked';
  link.revokedAt = new Date();
  link.revokedBy = userId;
  await link.save();

  await audit({
    action: 'GUARDIAN_LINK_REVOKED',
    actorUserId: userId,
    resourceId: link._id,
    before: { status: 'active' },
    after: { status: 'revoked', minorUserId: link.minorUserId, guardianUserId: link.guardianUserId },
  });

  return { revoked: true, linkId: link._id };
};

// ========================================
// ACTIVITY — guardian views the minor's totals
// ========================================
//
// Deliberately totals-only: income/spend/net for the current month plus
// trust grade — no transaction lines, goals or debts. Guardians oversee;
// they don't browse the child's ledger.
// ========================================

export const guardianActivity = async (guardianUserId, linkId) => {
  if (!mongoose.Types.ObjectId.isValid(linkId)) throw new AppError('Invalid link ID', 400);
  const link = await GuardianLink.findOne({
    _id: linkId, guardianUserId, status: 'active',
  });
  if (!link) throw new AppError('No active guardian link found', 404);

  const minorUserId = link.minorUserId;
  const [summary, trust, verification] = await Promise.all([
    getSummary(minorUserId).catch(() => null),
    PersonalTrustScore.findOne({ userId: minorUserId }).select('status grade score').lean(),
    getMyVerification(minorUserId),
  ]);

  return {
    minorName: (await User.findById(minorUserId).select('name').lean())?.name || 'Junior member',
    consentAt: link.consentAt,
    month: summary
      ? {
          income: summary.recorded?.monthIncome ?? 0,
          expense: summary.recorded?.monthExpense ?? 0,
          net: summary.recorded?.net ?? 0,
          currency: summary.currency || 'KES',
        }
      : null,
    trustScore: trust?.status === 'ready' ? { grade: trust.grade, score: trust.score } : null,
    verificationLevel: verification.levelKey,
    note: 'Totals only — guardians see summaries, not individual transactions.',
  };
};
