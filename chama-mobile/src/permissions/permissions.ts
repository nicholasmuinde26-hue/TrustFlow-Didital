import SHARED_ROLES from '../../../shared/roles.json';

// Role lists come from ChamaManager/shared/roles.json — the same file the
// web app's Permissions.js reads — so the two clients cannot drift apart.
// Permission RULES (the functions below) are ported 1:1 from Permissions.js.
//
// Chama (ChamaMembership.role):
//   member | treasurer | secretary | auditor | chairperson | committee_member | patron
//   Manager = treasurer OR chairperson.
//
// Contribution Group (ContributionGroupMember.role):
//   member | co_organizer | organizer
//   Manager = organizer OR co_organizer.
//
// Burial Chamas are Chama documents underneath — same role vocabulary.

export const CHAMA_BACKED_TYPES = SHARED_ROLES.chamaBackedTypes as readonly string[];
export const isChamaBacked = (type?: string) => CHAMA_BACKED_TYPES.includes(type as any);

export const CHAMA_ROLES = SHARED_ROLES.roles.chama;

export const CONTRIBUTION_GROUP_ROLES = SHARED_ROLES.roles.contributionGroup;

export function assignableRoles(type?: string): readonly string[] {
  if (isChamaBacked(type)) return CHAMA_ROLES;
  return SHARED_ROLES.roles.groupAssignable;
}

function isManager(role: string | undefined, type?: string): boolean {
  if (SHARED_ROLES.systemRoles.includes(role || '')) return true;
  if (isChamaBacked(type)) return SHARED_ROLES.managers.chama.includes(role || '');
  if (type === 'contribution-group') return SHARED_ROLES.managers.contributionGroup.includes(role || '');
  return false;
}

export function canManageMembers(role: string | undefined, type?: string) {
  return isManager(role, type);
}

export function canManageMembersAsChairperson(role: string | undefined, type?: string) {
  return isChamaBacked(type) && role === 'chairperson';
}

export function canEditChamaSettings(role: string | undefined) {
  return isManager(role, 'chama');
}

export function canEditMemberProfile(role: string | undefined, type: string | undefined, isSelf: boolean) {
  if (!isChamaBacked(type)) return false;
  return isSelf || isManager(role, type);
}

export function canManageAnnouncements(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return SHARED_ROLES.announcementManagerRoles.includes(role || '');
  return isManager(role, type);
}

export function canSubmitAnnouncements(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return Boolean(role);
  return isManager(role, type);
}

export function canPinAnnouncement(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return SHARED_ROLES.announcementManagerRoles.includes(role || '');
  return isManager(role, type);
}

export function canDeleteAnnouncement(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return SHARED_ROLES.announcementManagerRoles.includes(role || '');
  return isManager(role, type);
}

const ANNOUNCEMENT_APPROVER_ROLES: Record<string, string[]> = SHARED_ROLES.announcementApprovers;

export function canApproveAnnouncement(role: string | undefined, type?: string) {
  const approverRoles = type ? ANNOUNCEMENT_APPROVER_ROLES[type] : undefined;
  return !!approverRoles && approverRoles.includes(role || '');
}

export function announcementNeedsApproval(role: string | undefined, type?: string) {
  const approverRoles = type ? ANNOUNCEMENT_APPROVER_ROLES[type] : undefined;
  return !!approverRoles && !approverRoles.includes(role || '');
}

export function canManageMeetings(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return SHARED_ROLES.announcementManagerRoles.includes(role || '');
  return isManager(role, type);
}

const CHAMA_POLL_OFFICIAL_ROLES = SHARED_ROLES.pollOfficials;

export function canManagePolls(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return CHAMA_POLL_OFFICIAL_ROLES.includes(role || '');
  return isManager(role, type);
}

export function canInviteMembers(role: string | undefined, type?: string) {
  return type === 'contribution-group' && isManager(role, type);
}

// Logging group expenses mirrors the backend's requireContributionGroupManager.
export function canLogGroupExpense(role: string | undefined, type?: string) {
  return type === 'contribution-group' && isManager(role, type);
}

// ── Sensitive / management-only areas ────────────────────────────────

export function canViewLeadershipDesk(role: string | undefined, type?: string) {
  return isChamaBacked(type) && (isManager(role, 'chama') || role === 'secretary');
}

export function hasFullLeadershipDesk(role: string | undefined, type?: string) {
  return isChamaBacked(type) && isManager(role, 'chama');
}

export function isSecretaryDesk(role: string | undefined, type?: string) {
  return isChamaBacked(type) && role === 'secretary';
}

export function canViewCommandCenter(role: string | undefined, type?: string) {
  return canViewLeadershipDesk(role, type);
}

export function canViewAdministration(role: string | undefined, type?: string) {
  return isManager(role, type);
}

const CHAMA_BOOKS_OFFICIAL_ROLES = SHARED_ROLES.booksOfficials;

export function canViewFullBooks(role: string | undefined, type?: string) {
  return isChamaBacked(type) && CHAMA_BOOKS_OFFICIAL_ROLES.includes(role || '');
}

const LOAN_OFFICIAL_ROLES = SHARED_ROLES.loanOfficials;

export function isLoanOfficial(role: string | undefined, type?: string) {
  return type === 'chama' && LOAN_OFFICIAL_ROLES.includes(role || '');
}

export function canDisburseLoan(role: string | undefined, type?: string) {
  return type === 'chama' && SHARED_ROLES.managers.chama.includes(role || '');
}

const WITHDRAWAL_VIEW_ALL_ROLES = SHARED_ROLES.withdrawalViewAllRoles;

export function canViewAllWithdrawals(role: string | undefined, type?: string) {
  return type === 'chama' && WITHDRAWAL_VIEW_ALL_ROLES.includes(role || '');
}

export function canDecideWithdrawal(role: string | undefined, type?: string) {
  return type === 'chama' && SHARED_ROLES.managers.chama.includes(role || '');
}

export function canSettleWithdrawal(role: string | undefined, type?: string) {
  return type === 'chama' && role === 'treasurer';
}

export function canCancelAnyWithdrawal(role: string | undefined, type?: string) {
  return type === 'chama' && SHARED_ROLES.managers.chama.includes(role || '');
}

export function canManageTrustScore(role: string | undefined, type?: string) {
  return isChamaBacked(type) && SHARED_ROLES.managers.chama.includes(role || '');
}

export function canManageDisputes(role: string | undefined, type?: string) {
  return isChamaBacked(type) && SHARED_ROLES.disputesManagerRoles.includes(role || '');
}

export function canViewRatingDetail(role: string | undefined, type?: string) {
  return isChamaBacked(type) && SHARED_ROLES.ratingViewerRoles.includes(role || '');
}

export function canManageMgr(role: string | undefined, type?: string) {
  return type === 'chama' && role === 'treasurer';
}

export function canManageSavingsShareout(role: string | undefined, type?: string) {
  return type === 'chama' && isManager(role, 'chama');
}

export function canApproveSavingsShareout(role: string | undefined, type?: string) {
  return type === 'chama' && role === 'chairperson';
}

export function canPaySavingsShareoutItem(role: string | undefined, type?: string) {
  return type === 'chama' && role === 'treasurer';
}

const PAYOUT_OFFICIAL_ROLES = SHARED_ROLES.payoutOfficials;

export function isPayoutOfficial(role: string | undefined, type?: string) {
  return type === 'chama' && PAYOUT_OFFICIAL_ROLES.includes(role || '');
}

export function canSettlePayout(role: string | undefined, type?: string) {
  return type === 'chama' && role === 'treasurer';
}

export function canCancelPayout(role: string | undefined, type?: string) {
  return type === 'chama' && SHARED_ROLES.managers.chama.includes(role || '');
}

export function canManageBurialChamaSetup(role: string | undefined, type?: string) {
  return type === 'burial-chama' && isManager(role, type);
}
