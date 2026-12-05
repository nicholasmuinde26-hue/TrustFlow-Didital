import crypto from "node:crypto";
import mongoose from "mongoose";
import AppError from "../../utils/AppError.js";
import ChamaMembership from "../../models/ChamaMembership.js";
import ChamaProfile from "../../models/ChamaProfile.js";
import ChamaGoal from "../../models/ChamaGoal.js";
import ChamaLoan from "../../models/ChamaLoan.js";
import ChamaMemberKyc from "../../models/ChamaMemberKyc.js";
import ChamaMeetingRecord from "../../models/ChamaMeetingRecord.js";
import ChamaInvitation from "../../models/ChamaInvitation.js";
import Chama from "../../models/Chama.js";
import User from "../../models/User.js";
import { assertImageDataUri, IMAGE_LIMITS, cleanText } from "../../utils/imageData.js";
import { getChamaPublicPage } from "./publicProfiles.service.js";
import { formatPhone } from "../../utils/phone.js";
import { assertPersonalTrustGrade } from "../personal/personal.trust.service.js";
import { assertVerificationLevel } from "../verification/verification.service.js";
import { assertInvitePhoneMatches, assertInviteRoleAllowed, assertMemberCanRejoin } from "./chamaInvitation.rules.js";

// officialRoles gates broad chama-management permissions (dashboard's
// "officials" widget, who can create invites/goals/meeting records —
// see official() in chamaOperations.controller.js and canManage()
// below). Deliberately NOT expanded to committee_member/patron: those
// roles are governance/voting and advisory respectively, not general
// management officials.
export const officialRoles = ["chairperson", "treasurer", "secretary"];

export async function assertActiveTreasurer(chamaId) {
  const treasurer = await ChamaMembership.findOne({
    chama_id: chamaId,
    role: "treasurer",
    status: "active",
  }).select("_id").lean();

  if (!treasurer) {
    throw new AppError(
      "This Chama cannot operate without an active Treasurer. Please promote an active member to Treasurer before continuing.",
      403
    );
  }

  return treasurer;
}
export const canManage = (membership) => officialRoles.includes(membership.role);
export const requireRole = (membership, roles) => { if (!roles.includes(membership.role)) throw new AppError("You do not have permission for this Chama action", 403); };

// Separate from officialRoles: this is every role assignOfficial() is
// allowed to hand out via PUT /officials/:membershipId, which is a
// distinct, broader concern from "who counts as an official" above —
// mirrors ALLOWED_ROLES in member.service.js's updateMemberRole (the
// Members-page role dropdown covers the same full role set).
export const ASSIGNABLE_ROLES = ["member", "chairperson", "treasurer", "secretary", "auditor", "committee_member", "patron"];

export async function dashboard(chamaId, membership) {
  const [profile, goals, loans, kyc, meetings, officials, members, pendingKyc] = await Promise.all([
    ChamaProfile.findOne({ chama_id: chamaId }), ChamaGoal.find({ chama_id: chamaId, status: "active" }).sort({ createdAt: -1 }),
    ChamaLoan.find(canManage(membership) ? { chama_id: chamaId } : { chama_id: chamaId, membership_id: membership._id }).sort({ createdAt: -1 }), ChamaMemberKyc.findOne({ chama_id: chamaId, membership_id: membership._id }).select("-selfie_url -id_document_url").lean(),
    ChamaMeetingRecord.find({ chama_id: chamaId }).sort({ createdAt: -1 }).limit(5), ChamaMembership.find({ chama_id: chamaId, status: "active", role: { $in: officialRoles } }).populate("user_id", "name phone"), ChamaMembership.find({ chama_id: chamaId, status: "active" }).populate("user_id", "name phone"),
    ["chairperson", "treasurer"].includes(membership.role) ? ChamaMemberKyc.find({ chama_id: chamaId, status: "pending", membership_id: { $ne: membership._id } }).select("-selfie_url -id_document_url").populate({ path: "membership_id", select: "role user_id", populate: { path: "user_id", select: "name" } }).sort({ createdAt: 1 }).lean() : [],
  ]);
  return { profile, goals, loans, kyc, meetings, officials, members, pendingKyc, membership };
}
export async function getProfile(chamaId) {
  let profile = await ChamaProfile.findOne({ chama_id: chamaId });
  if (!profile) {
    profile = await ChamaProfile.findOneAndUpdate(
      { chama_id: chamaId },
      { $setOnInsert: { chama_id: chamaId, contribution_cycle: "monthly", fine_amount: 0 } },
      { upsert: true, returnDocument: 'after' }
    );
  }
  return profile;
}

export async function updateProfile(chamaId, data) {
  const allowed = ["constitution_url", "contribution_cycle", "fine_amount", "loan_policy", "meeting_day", "approval_threshold", "required_payout_approvals", "mpesa_shortcode", "mpesa_account_reference", "bank_name", "bank_account_name", "bank_account_number", "kyc_requirements", "public_profile"];
  const safe = Object.fromEntries(allowed.filter((key) => Object.hasOwn(data || {}, key) && key !== "public_profile").map((key) => [key, data[key]]));
  // Legacy clients still send public_profile here. Merge the text fields
  // one by one: replacing the whole subdocument would erase the logo and
  // cover image. Images are only ever changed via PUT /public-profile.
  if (data?.public_profile && typeof data.public_profile === "object") {
    for (const key of ["enabled", "description", "location", "purpose", "contact_email", "website"]) {
      if (Object.hasOwn(data.public_profile, key)) safe[`public_profile.${key}`] = data.public_profile[key];
    }
  }
  return ChamaProfile.findOneAndUpdate({ chama_id: chamaId }, { $set: safe, $setOnInsert: { chama_id: chamaId } }, { returnDocument: 'after', upsert: true, runValidators: true });
}
export async function assignOfficial(chamaId, membershipId, role) {
  if (!ASSIGNABLE_ROLES.includes(role)) {
    throw new AppError(`Role must be one of: ${ASSIGNABLE_ROLES.join(", ")}`, 400);
  }

  const member = await ChamaMembership.findOne({
    _id: membershipId,
    chama_id: chamaId,
    status: "active",
  });

  if (!member) throw new AppError("Active member not found", 404);

  const restrictedRoles = ["treasurer", "secretary", "auditor", "chairperson", "committee_member", "patron"];
  if (
    restrictedRoles.includes(role) &&
    member.management_restriction_until &&
    new Date(member.management_restriction_until) > new Date()
  ) {
    throw new AppError(
      `This member cannot be promoted to a management role until ${new Date(member.management_restriction_until).toLocaleDateString("en-KE")}.`,
      403
    );
  }

  if (role === "treasurer") {
    const existingTreasurer = await ChamaMembership.findOne({
      chama_id: chamaId,
      role: "treasurer",
      status: "active",
      _id: { $ne: membershipId },
    });
    if (existingTreasurer) {
      throw new AppError("This Chama already has an active Treasurer", 409);
    }
  }

  member.role = role;
  if (role === "patron") member.payout_position = null;
  await member.save();
  return member;
}
export async function createGoal(chamaId, userId, data) { if (!data.name || Number(data.target_amount) <= 0) throw new AppError("Goal name and target amount are required", 400); return ChamaGoal.create({ chama_id: chamaId, name: data.name, target_amount: data.target_amount, target_date: data.target_date || null, created_by: userId }); }
const KYC_FIELDS = new Set(["date_of_birth", "residential_area", "occupation", "next_of_kin_name", "next_of_kin_phone"]);
export async function submitKyc(chamaId, membershipId, data) {
  if (!data.id_number || !data.selfie_url || !data.id_document_url) throw new AppError("ID number, ID document, and selfie are required", 400);
  assertImageDataUri(data.selfie_url, { label: "Selfie", maxChars: IMAGE_LIMITS.kyc });
  assertImageDataUri(data.id_document_url, { label: "ID document", maxChars: IMAGE_LIMITS.kyc });
  const current = await ChamaMemberKyc.findOne({ chama_id: chamaId, membership_id: membershipId }).select("status").lean();
  if (current?.status === "verified") throw new AppError("Your identity is already verified. Ask the chairperson or treasurer if something needs to change.", 409);
  const profile = await getProfile(chamaId);
  const required = profile.kyc_requirements || [];
  const details = data.additional_details || {};
  for (const field of required) {
    if (!KYC_FIELDS.has(field) || !String(details[field] || "").trim()) throw new AppError(`Please provide ${field.replaceAll("_", " ")}`, 400);
  }
  const safeDetails = Object.fromEntries(required.filter((field) => KYC_FIELDS.has(field)).map((field) => [field, String(details[field] || "").trim().slice(0, 300)]));
  return ChamaMemberKyc.findOneAndUpdate({ chama_id: chamaId, membership_id: membershipId }, { $set: { id_number: cleanText(data.id_number, 30), selfie_url: data.selfie_url, id_document_url: data.id_document_url, additional_details: safeDetails, status: "pending", rejection_reason: "", reviewed_by: null, reviewed_at: null } }, { upsert: true, returnDocument: 'after', runValidators: true });
}
export async function reviewKyc(chamaId, membershipId, userId, status, reason = "") {
  if (!["verified", "rejected"].includes(status)) throw new AppError("Invalid KYC review status", 400);
  if (status === "rejected" && !String(reason).trim()) throw new AppError("A reason is required when rejecting KYC", 400);
  const kyc = await ChamaMemberKyc.findOneAndUpdate({ chama_id: chamaId, membership_id: membershipId }, { status, rejection_reason: status === "rejected" ? String(reason).trim().slice(0, 500) : "", reviewed_by: userId, reviewed_at: new Date() }, { returnDocument: 'after' }).select("-selfie_url -id_document_url");
  if (!kyc) throw new AppError("KYC submission not found", 404);
  return kyc;
}

export const getPublicProfile = (chamaId) => getChamaPublicPage(chamaId);
export async function createInvite(chamaId, userId, data = {}) {
  assertInviteRoleAllowed(data.role);
  const phone = data.phone ? formatPhone(data.phone) : null;
  const maxUses = phone ? 1 : Number(data.max_uses ?? 100);
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 500) throw new AppError("Invite max_uses must be between 1 and 500", 400);
  const expiresAt = data.expires_at ? new Date(data.expires_at) : new Date(Date.now() + 7 * 86400000);
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) throw new AppError("Invite expiration must be a future date", 400);
  const token = crypto.randomBytes(24).toString("hex");
  const invitation = await ChamaInvitation.create({ chama_id: chamaId, phone, role: "member", token, invited_by: userId, expires_at: expiresAt, max_uses: maxUses });
  return { invitation, token, join_path: `/chamas/join?token=${token}` };
}

// ========================================
// PREVIEW INVITE (PUBLIC, UNAUTHENTICATED)
// ========================================
//
// Lets the join-link landing page show "You've been invited to join
// <Chama name>" BEFORE the visitor logs in or creates an account.
// Deliberately exposes only non-sensitive fields — no financial data,
// no member list.
//
// ========================================

export async function previewInvite(token) {
  const invite = await ChamaInvitation.findOne({ token, revoked_at: null })
    .populate("chama_id", "name status")
    .populate("invited_by", "name");

  if (!invite) {
    throw new AppError("This invite link is invalid", 404);
  }

  const expired = invite.expires_at.getTime() < Date.now();
  const exhausted = (invite.use_count || 0) >= (invite.max_uses || 100);
  const chamaActive = invite.chama_id?.status === "active";

  return {
    valid: Boolean(!expired && !exhausted && chamaActive && invite.chama_id),
    expired,
    exhausted,
    phone_bound: Boolean(invite.phone),
    chama: invite.chama_id ? { id: invite.chama_id._id, name: invite.chama_id.name } : null,
    role: invite.role,
    invited_by: invite.invited_by ? { name: invite.invited_by.name } : null,
    expires_at: invite.expires_at,
  };
}

// ========================================
// ACCEPT INVITE -> REQUEST TO JOIN
// ========================================
//
// An invitation requests membership but never grants access immediately.
// Phone-bound invitations must be accepted by the matching user account.
// It creates a
// ChamaMembership with status "pending", which requireChamaMember
// rejects until the Treasurer or Chairperson approves it (see
// member.service.js updateMemberStatus / member.routes.js
// GET /:chamaId/members/join-requests).
//
// ========================================

export async function acceptInvite(token, userId) {
  const invite = await ChamaInvitation.findOne({ token, expires_at: { $gt: new Date() }, revoked_at: null });
  if (!invite) throw new AppError("This invite link is invalid or has expired", 404);

  const user = await User.findById(userId).select("phone").lean();
  if (!user) throw new AppError("Account not found", 404);
  assertInvitePhoneMatches(invite.phone, user.phone);

  const existing = await ChamaMembership.findOne({ chama_id: invite.chama_id, user_id: userId });

  const chama = await Chama.findById(invite.chama_id).select('chama_type workspace_config join_requirements').lean();
  const cooldownDays = ['burial', 'burial_welfare'].includes(chama?.chama_type) || ['burial', 'burial_welfare'].includes(chama?.workspace_config?.preset) ? 180 : 30;
  assertMemberCanRejoin(existing, new Date(), cooldownDays);
  await assertPersonalTrustGrade(chama, userId);
  await assertVerificationLevel(chama, userId);

  const now = new Date();
  const claimedInvite = await ChamaInvitation.findOneAndUpdate(
    { _id: invite._id, revoked_at: null, expires_at: { $gt: now }, $expr: { $lt: [{ $ifNull: ["$use_count", 0] }, { $ifNull: ["$max_uses", 100] }] } },
    { $inc: { use_count: 1 } },
    { new: true }
  );
  if (!claimedInvite) throw new AppError("This invite link has expired, been revoked, or reached its usage limit", 409);

  let member;
  try {
    member = await ChamaMembership.findOneAndUpdate(
      { chama_id: invite.chama_id, user_id: userId },
      {
        $setOnInsert: { invited_by: invite.invited_by, joined_at: now },
        $set: { role: "member", status: "pending", payout_position: null, accepted_at: null, removed_at: null, removed_by: null, suspended_at: null },
      },
      { upsert: true, returnDocument: 'after' }
    );
    await ChamaInvitation.updateOne(
      { _id: claimedInvite._id },
      { $set: { accepted_at: now }, $push: { uses: { user_id: userId, membership_id: member._id, accepted_at: now } } }
    );
  } catch (error) {
    await ChamaInvitation.updateOne({ _id: claimedInvite._id, use_count: { $gt: 0 } }, { $inc: { use_count: -1 } });
    throw error;
  }

  await member.populate("chama_id", "name");

  return member;
}

export async function revokeInvite(chamaId, invitationId) {
  const invitation = await ChamaInvitation.findOneAndUpdate(
    { _id: invitationId, chama_id: chamaId, revoked_at: null },
    { $set: { revoked_at: new Date() } },
    { new: true }
  );
  if (!invitation) throw new AppError("Active invitation not found", 404);
  return invitation;
}

// Officials list every invite link minted for their Chama so they can
// see reuse counts and revoke stale links (DELETE /invitations/:id).
export async function listInvites(chamaId) {
  return ChamaInvitation.find({ chama_id: chamaId })
    .populate("invited_by", "name phone")
    .populate("uses.user_id", "name")
    .sort({ createdAt: -1 })
    .lean();
}

// Phone-bound invite links addressed to the current user's account
// phone. "pending" (default) returns only links still usable right
// now; "all" includes expired/revoked/exhausted history. Open links
// (no phone) can't be "received" by anyone, so they never appear here —
// officials see those via listInvites() above.
export async function getMyInvitations(userId, { status = "pending" } = {}) {
  if (!["pending", "all"].includes(status)) throw new AppError("Invalid invitation status filter", 400);
  const user = await User.findById(userId).select("phone").lean();
  if (!user) throw new AppError("Account not found", 404);

  let phone = null;
  try { phone = user.phone ? formatPhone(user.phone) : null; } catch { phone = null; }
  if (!phone) return { invitations: [] };

  const now = new Date();
  const query = { phone };
  if (status !== "all") {
    query.revoked_at = null;
    query.expires_at = { $gt: now };
    query.$expr = { $lt: [{ $ifNull: ["$use_count", 0] }, { $ifNull: ["$max_uses", 100] }] };
  }

  const invitations = await ChamaInvitation.find(query)
    .populate("chama_id", "name status")
    .populate("invited_by", "name")
    .sort({ createdAt: -1 })
    .lean();

  // One membership query for every Chama referenced, instead of a
  // per-invite lookup — invite volumes per user are small but this
  // keeps it flat regardless.
  const chamaIds = [...new Set(invitations.map((i) => i.chama_id?._id || i.chama_id).filter(Boolean).map(String))];
  const memberships = await ChamaMembership.find({ user_id: userId, chama_id: { $in: chamaIds } }).select("chama_id status").lean();
  const memberByChama = new Map(memberships.map((m) => [String(m.chama_id), m]));
  const filtered = invitations.filter((invite) => {
    const chamaId = invite.chama_id?._id || invite.chama_id;
    if (!chamaId) return false;
    if ((invite.uses || []).some((use) => String(use.user_id) === String(userId))) return false;
    const member = memberByChama.get(String(chamaId));
    return !(member && (member.status === "active" || member.status === "pending"));
  });

  return { invitations: filtered };
}

// Respond to a phone-bound invite by id (the Invitations page lists
// these via getMyInvitations). "accept" runs the exact same claim
// path as the token-based accept; "decline" is acknowledged but stores
// nothing — link invites have no per-user decline state, the link just
// goes unused and expires.
export async function respondToInvitation(invitationId, userId, action) {
  if (!["accept", "decline"].includes(action)) {
    throw new AppError("action must be 'accept' or 'decline'", 400);
  }
  const invite = await ChamaInvitation.findById(invitationId).select("token phone").lean();
  if (!invite) throw new AppError("Invitation not found", 404);

  const user = await User.findById(userId).select("phone").lean();
  if (!user) throw new AppError("Account not found", 404);
  assertInvitePhoneMatches(invite.phone, user.phone);

  if (action === "decline") return { declined: true };
  const membership = await acceptInvite(invite.token, userId);
  return { membership };
}

// ========================================
// MY PENDING JOIN REQUESTS
// ========================================
//
// Lets a user who requested to join a Chama (and then navigated away)
// check whether they're still waiting on approval.
//
// ========================================

export async function getMyPendingRequests(userId) {
  return ChamaMembership.find({ user_id: userId, status: "pending" })
    .populate("chama_id", "name")
    .sort({ createdAt: -1 });
}
// Loan application/approval/disbursement now live in modules/loans/*
// (loanApplication.service.js, loanApproval.service.js, loanDisbursement.service.js).
// `dashboard()` above still reads ChamaLoan directly for the command-center feed.
export async function listMeetingRecords(chamaId, { status } = {}) {
  const query = { chama_id: chamaId };
  if (status) {
    if (!["scheduled", "live", "closed"].includes(status)) throw new AppError("Invalid meeting status filter", 400);
    query.status = status;
  }
  return ChamaMeetingRecord.find(query)
    .populate("created_by", "name")
    .populate({ path: "attendance.membership_id", select: "role user_id", populate: { path: "user_id", select: "name phone" } })
    .populate({ path: "votes.ballots.membership_id", select: "role user_id", populate: { path: "user_id", select: "name" } })
    .sort({ createdAt: -1 })
    .lean();
}
export async function createMeetingRecord(chamaId, userId, data) { if (!data.title) throw new AppError("Meeting title is required", 400); return ChamaMeetingRecord.create({ chama_id: chamaId, title: data.title, agenda: (data.agenda || []).map((text) => ({ text })), status: "live", created_by: userId }); }
export async function checkIn(chamaId, meetingId, membership) { const meeting = await ChamaMeetingRecord.findOne({ _id: meetingId, chama_id: chamaId, status: "live" }); if (!meeting) throw new AppError("Live meeting not found", 404); if (!meeting.attendance.some((item) => String(item.membership_id) === String(membership._id))) meeting.attendance.push({ membership_id: membership._id, checked_in_at: new Date(), check_in_code: crypto.randomUUID() }); await meeting.save(); return meeting; }
export async function vote(chamaId, meetingId, membership, voteIndex, option) { const meeting = await ChamaMeetingRecord.findOne({ _id: meetingId, chama_id: chamaId, status: "live" }); const vote = meeting?.votes?.[Number(voteIndex)]; if (!vote || !vote.options.includes(option)) throw new AppError("Vote or option not found", 404); if (vote.ballots.some((item) => String(item.membership_id) === String(membership._id))) throw new AppError("You have already voted", 409); vote.ballots.push({ membership_id: membership._id, option }); await meeting.save(); return meeting; }
export async function updateMeetingRecord(chamaId, meetingId, data) { const meeting = await ChamaMeetingRecord.findOne({ _id: meetingId, chama_id: chamaId }); if (!meeting) throw new AppError("Meeting record not found", 404); if (data.minutes !== undefined) meeting.minutes = data.minutes; if (data.new_vote?.question && Array.isArray(data.new_vote.options)) meeting.votes.push({ question: data.new_vote.question, options: data.new_vote.options, ballots: [] }); if (data.close) { meeting.status = "closed"; meeting.votes.forEach((vote) => { const totals = vote.ballots.reduce((all, ballot) => ({ ...all, [ballot.option]: (all[ballot.option] || 0) + 1 }), {}); vote.resolution = Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] || "No votes cast"; }); } await meeting.save(); return meeting; }
