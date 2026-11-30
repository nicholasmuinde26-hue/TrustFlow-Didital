// Ported from the web app's modules/workspaces/permissions/Permissions.js.
// Single source of truth for role/permission decisions — never check a
// role string directly in a screen; route through these helpers.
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

export const CHAMA_BACKED_TYPES = ['chama', 'burial-chama'] as const;
export const isChamaBacked = (type?: string) => CHAMA_BACKED_TYPES.includes(type as any);

export const CHAMA_ROLES = [
  'member',
  'treasurer',
  'secretary',
  'auditor',
  'chairperson',
  'committee_member',
  'patron',
] as const;

export const CONTRIBUTION_GROUP_ROLES = ['member', 'co_organizer', 'organizer'] as const;

export function assignableRoles(type?: string): readonly string[] {
  if (isChamaBacked(type)) return CHAMA_ROLES;
  return ['member', 'co_organizer'];
}

function isManager(role: string | undefined, type?: string): boolean {
  if (role === 'super_admin' || role === 'sub_admin') return true;
  if (isChamaBacked(type)) return role === 'treasurer' || role === 'chairperson';
  if (type === 'contribution-group') return role === 'organizer' || role === 'co_organizer';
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
  if (isChamaBacked(type)) return ['chairperson', 'treasurer', 'secretary'].includes(role || '');
  return isManager(role, type);
}

export function canSubmitAnnouncements(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return Boolean(role);
  return isManager(role, type);
}

export function canPinAnnouncement(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return ['chairperson', 'treasurer', 'secretary'].includes(role || '');
  return isManager(role, type);
}

export function canDeleteAnnouncement(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return ['chairperson', 'treasurer', 'secretary'].includes(role || '');
  return isManager(role, type);
}

const ANNOUNCEMENT_APPROVER_ROLES: Record<string, string[]> = {
  chama: ['chairperson', 'secretary'],
  'contribution-group': ['organizer'],
};

export function canApproveAnnouncement(role: string | undefined, type?: string) {
  const approverRoles = type ? ANNOUNCEMENT_APPROVER_ROLES[type] : undefined;
  return !!approverRoles && approverRoles.includes(role || '');
}

export function announcementNeedsApproval(role: string | undefined, type?: string) {
  const approverRoles = type ? ANNOUNCEMENT_APPROVER_ROLES[type] : undefined;
  return !!approverRoles && !approverRoles.includes(role || '');
}

export function canManageMeetings(role: string | undefined, type?: string) {
  if (isChamaBacked(type)) return ['chairperson', 'treasurer', 'secretary'].includes(role || '');
  return isManager(role, type);
}

const CHAMA_POLL_OFFICIAL_ROLES = ['chairperson', 'secretary', 'treasurer', 'committee_member'];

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

const CHAMA_BOOKS_OFFICIAL_ROLES = ['chairperson', 'treasurer', 'auditor'];

export function canViewFullBooks(role: string | undefined, type?: string) {
  return isChamaBacked(type) && CHAMA_BOOKS_OFFICIAL_ROLES.includes(role || '');
}

const LOAN_OFFICIAL_ROLES = ['treasurer', 'chairperson', 'secretary', 'auditor', 'committee_member'];

export function isLoanOfficial(role: string | undefined, type?: string) {
  return type === 'chama' && LOAN_OFFICIAL_ROLES.includes(role || '');
}

export function canDisburseLoan(role: string | undefined, type?: string) {
  return type === 'chama' && ['treasurer', 'chairperson'].includes(role || '');
}

const WITHDRAWAL_VIEW_ALL_ROLES = ['treasurer', 'chairperson', 'secretary', 'auditor'];

export function canViewAllWithdrawals(role: string | undefined, type?: string) {
  return type === 'chama' && WITHDRAWAL_VIEW_ALL_ROLES.includes(role || '');
}

export function canDecideWithdrawal(role: string | undefined, type?: string) {
  return type === 'chama' && ['treasurer', 'chairperson'].includes(role || '');
}

export function canSettleWithdrawal(role: string | undefined, type?: string) {
  return type === 'chama' && role === 'treasurer';
}

export function canCancelAnyWithdrawal(role: string | undefined, type?: string) {
  return type === 'chama' && ['treasurer', 'chairperson'].includes(role || '');
}

export function canManageTrustScore(role: string | undefined, type?: string) {
  return isChamaBacked(type) && (role === 'treasurer' || role === 'chairperson');
}

export function canManageDisputes(role: string | undefined, type?: string) {
  return isChamaBacked(type) && ['secretary', 'treasurer', 'chairperson'].includes(role || '');
}

export function canViewRatingDetail(role: string | undefined, type?: string) {
  return isChamaBacked(type) && ['treasurer', 'auditor'].includes(role || '');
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

const PAYOUT_OFFICIAL_ROLES = ['treasurer', 'chairperson', 'secretary', 'auditor', 'committee_member'];

export function isPayoutOfficial(role: string | undefined, type?: string) {
  return type === 'chama' && PAYOUT_OFFICIAL_ROLES.includes(role || '');
}

export function canSettlePayout(role: string | undefined, type?: string) {
  return type === 'chama' && role === 'treasurer';
}

export function canCancelPayout(role: string | undefined, type?: string) {
  return type === 'chama' && ['treasurer', 'chairperson'].includes(role || '');
}

export function canManageBurialChamaSetup(role: string | undefined, type?: string) {
  return type === 'burial-chama' && isManager(role, type);
}
