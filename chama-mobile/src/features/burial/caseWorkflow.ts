// Burial case workflow — mirrors the backend state machine in
// backend/src/modules/burialChama/burialChama.service.js
// (updateBurialCaseStatus + the dedicated action endpoints).
// The backend remains the authority; this exists so the UI only offers
// actions the caller's role can actually complete.

export const CASE_OFFICIAL_ROLES = ['chairperson', 'treasurer', 'secretary'];
export const CASE_COMMITTEE_ROLES = [...CASE_OFFICIAL_ROLES, 'committee_member'];
export const CASE_HOME_VISIT_ROLES = ['chairperson', 'secretary'];
export const CASE_PAYOUT_ROLES = ['treasurer', 'chairperson'];

// Exact copy of the backend `transitions` table.
export const CASE_TRANSITIONS: Record<string, string[]> = {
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

// Targets the backend refuses via PUT /cases/:id/status — approval must go
// through committee voting, payout stages through the dual-approval flow.
const BLOCKED_STATUS_TARGETS = new Set([
  'approved',
  'payment_authorized',
  'disbursement',
  'confirmed',
  'closed',
]);

// Backend: verified/rejected (and the payout-flow statuses) need an
// official; every other transition accepts committee members too.
const OFFICIAL_ONLY_TARGETS = new Set([
  'verified',
  'payment_authorized',
  'disbursement',
  'confirmed',
  'closed',
  'rejected',
]);

export const CLOSED_CASE_STATUSES = ['disbursed', 'closed', 'rejected', 'cancelled', 'confirmed'];
export const PAYOUT_PIPELINE_STATUSES = ['awaiting_approval', 'processing', 'settlement_pending', 'paid', 'failed'];

export function nextCaseStatuses(status: string | undefined): string[] {
  return (CASE_TRANSITIONS[status || ''] || []).filter((t) => !BLOCKED_STATUS_TARGETS.has(t));
}

/** Whether `role` may request `target` from `from` via the status endpoint. */
export function canTransitionStatus(role: string | undefined, from: string | undefined, target: string): boolean {
  if (!nextCaseStatuses(from).includes(target)) return false;
  if (target === 'verified') return role === 'treasurer'; // treasurer verification stage
  if (OFFICIAL_ONLY_TARGETS.has(target)) return CASE_OFFICIAL_ROLES.includes(role || '');
  return CASE_COMMITTEE_ROLES.includes(role || '');
}

/** Treasurer-only document verification; claimants can't verify their own. */
export function canVerifyCaseDocument(role: string | undefined, ownClaim: boolean): boolean {
  return role === 'treasurer' && !ownClaim;
}

/** Chairperson/secretary record home visits; claimants excluded. */
export function canRecordHomeVisit(role: string | undefined, ownClaim: boolean): boolean {
  return CASE_HOME_VISIT_ROLES.includes(role || '') && !ownClaim;
}

export function canResolveFraudFlag(role: string | undefined, ownClaim: boolean): boolean {
  return CASE_HOME_VISIT_ROLES.includes(role || '') && !ownClaim;
}

export function canCalculateBenefit(role: string | undefined, status: string | undefined): boolean {
  return ['verified', 'eligibility_check'].includes(status || '') && CASE_PAYOUT_ROLES.includes(role || '');
}

export function canVoteOnCase(role: string | undefined, ownClaim: boolean, status: string | undefined): boolean {
  return status === 'committee_review' && CASE_COMMITTEE_ROLES.includes(role || '') && !ownClaim;
}

/** Payout request: treasurer/chairperson, case approved, not own claim. */
export function canRequestPayout(role: string | undefined, ownClaim: boolean, status: string | undefined): boolean {
  return CASE_PAYOUT_ROLES.includes(role || '') && status === 'approved' && !ownClaim;
}

/** Disburse: payout roles, not own claim, and the member didn't approve it. */
export function canDisbursePayout(
  role: string | undefined,
  ownClaim: boolean,
  membershipId: string | undefined,
  approvals: { approver_id?: any }[] | undefined,
): boolean {
  if (!CASE_PAYOUT_ROLES.includes(role || '') || ownClaim) return false;
  return !(approvals || []).some((a) => String(a?.approver_id?._id || a?.approver_id) === String(membershipId));
}

export function isCaseClosed(status: string | undefined): boolean {
  return CLOSED_CASE_STATUSES.includes(status || '');
}
