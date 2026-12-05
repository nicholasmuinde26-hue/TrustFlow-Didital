// Burial case status machine — single source of truth for valid transitions
// and role gates. Pure functions only (no mongoose) so node:test can cover
// them and the mobile app can mirror the same rules.
//
// NOTE: 'approved' and the payout-flow statuses appear in the transition
// table but are BLOCKED_STATUS_TARGETS — the service rejects them here and
// routes those stages through committee voting / the dual-approval payout
// flow instead.

export const CASE_OFFICIAL_ROLES = ['chairperson', 'treasurer', 'secretary'];
export const CASE_COMMITTEE_ROLES = [...CASE_OFFICIAL_ROLES, 'committee_member'];

export const CASE_STATUS_TRANSITIONS = {
  reported: ['documents_pending', 'under_review', 'cancelled'],
  documents_pending: ['under_review', 'cancelled'],
  under_review: ['verified', 'documentation_required', 'rejected', 'cancelled'],
  documentation_required: ['under_review', 'cancelled'],
  verified: ['eligibility_check', 'rejected'],
  eligibility_check: ['benefit_calculated', 'rejected'],
  benefit_calculated: ['committee_review', 'rejected'],
  committee_review: ['approved', 'rejected', 'appeal'],
  approved: ['payment_authorized', 'appeal'],
  payment_authorized: ['disbursement', 'cancelled'],
  disbursement: ['confirmed'],
  confirmed: ['closed'],
  rejected: ['appeal'],
  appeal: ['under_review', 'rejected', 'approved'],
  cancelled: [],
};

// Targets refused by PUT /cases/:id/status — they have dedicated flows.
export const BLOCKED_STATUS_TARGETS = new Set([
  'approved',
  'payment_authorized',
  'disbursement',
  'confirmed',
  'closed',
]);

// verified/rejected and every payout-flow status need an official;
// all other transitions accept committee members too.
export const OFFICIAL_ONLY_TARGETS = new Set([
  'verified',
  'payment_authorized',
  'disbursement',
  'confirmed',
  'closed',
  'rejected',
]);

export function nextCaseStatuses(status) {
  return (CASE_STATUS_TRANSITIONS[status] || []).filter((t) => !BLOCKED_STATUS_TARGETS.has(t));
}

/** Roles permitted to request `target` via the generic status endpoint. */
export function rolesAllowedForTarget(target) {
  return OFFICIAL_ONLY_TARGETS.has(target) ? CASE_OFFICIAL_ROLES : CASE_COMMITTEE_ROLES;
}

/** Full check used by the UI mirror: transition exists, not blocked, role ok. */
export function canRoleMakeTransition(role, from, target) {
  if (!nextCaseStatuses(from).includes(target)) return false;
  if (target === 'verified') return role === 'treasurer';
  return rolesAllowedForTarget(target).includes(role);
}
