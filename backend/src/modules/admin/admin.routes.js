import express from 'express';
import {
  getMyAdminProfileController,
  listAdminCategoriesController,
  suspendSubAdminController,
  reinstateSubAdminController,
  getOverviewStatsController,
  getExecutiveOverviewController,
  listUsersController,
  updateUserStatusController,
  updateWorkspaceStatusController,
  broadcastNotificationController,
  listSubAdminsController,
  promoteSubAdminController,
  updateSubAdminPermissionsController,
  demoteSubAdminController,
  listWorkspaceRequestsController,
  listPublicGivingReportsController,
  reviewPublicGivingReportsController,
  getWorkspaceRequestController,
  updateWorkspaceRequestController,
  approveWorkspaceRequestController,
  rejectWorkspaceRequestController,
  listModuleChangeRequestsController,
  approveModuleChangeController,
  rejectModuleChangeController,
  listFeatureManagedChamasController,
  configureChamaFeaturesController,
  listWorkspaceTemplatesController,
  seedWorkspaceTemplatesController,
  updateWorkspaceTemplateController,
  previewWorkspaceTemplateApplyController,
  applyWorkspaceTemplateController,
  rollbackWorkspaceTemplateController,
  getEntityDetailController,
  updateChamaMemberController,
  searchPeopleController,
  listAdminActivityController,
  createAdminStepUpController,
  listMyAdminSessionsController,
  revokeMyAdminSessionController,
  listChamaKycController,
  getChamaKycController,
  reviewChamaKycController,
  getPlatformSettingsController,
  updatePlatformSettingsController,
  exportUsersCsvController,
  exportTransactionsCsvController,
  exportContributionsCsvController,
  listAdminDisputesController,
  updateAdminDisputeController,
  startImpersonationController,
} from './admin.controller.js';
import { protect } from '../../middleware/auth.middleware.js';
import { requireAdmin, requireSuperAdmin, requireAdminPermission, requireAdminStepUp } from '../../middleware/admin.middleware.js';

const router = express.Router();

// All routes require authentication and at least Sub-Admin role
router.use(protect, requireAdmin);

// Every admin can identify themselves and see the category catalog — the
// frontend uses this to build a permission-aware nav instead of trusting
// the client to know which workspaces it should render.
router.get('/me', getMyAdminProfileController);
router.get('/categories', listAdminCategoriesController);
router.post('/step-up', createAdminStepUpController);
router.get('/sessions', listMyAdminSessionsController);
router.delete('/sessions/:sessionId', revokeMyAdminSessionController);

// Overview statistics — coarse, non-sensitive counts every admin sees
// regardless of category, for situational awareness on the landing screen.
router.get('/overview', getOverviewStatsController);

// Executive (cross-workspace) overview — Screen 1 of the platform:
// groups, members, transactions, money processed, verified %, risk
// alerts, pending approvals across the whole platform
router.get('/overview/executive', getExecutiveOverviewController);

// Immutable admin activity trail. Historically Super-Admin-only; now also
// open to any category whose profile grants `auditLogs` (Security and
// Compliance do by default) so a Security Admin can actually "inspect the
// system wholly" as intended — reading it never allows changing it, since
// PlatformAdminAuditLog rejects every update/delete at the schema level.
router.get('/activity', requireAdminPermission('auditLogs'), listAdminActivityController);

// User management
router.get('/users', requireAdminPermission('users'), listUsersController);
router.patch('/users/:userId/status', requireAdminPermission('users'), requireAdminStepUp, updateUserStatusController);
router.post('/broadcast', requireSuperAdmin, requireAdminStepUp, broadcastNotificationController);

// Global people search — "who is who where" across every chama, business
// and contribution group
router.get('/people', requireAdminPermission('users'), searchPeopleController);

// Workspace directory drill-down — full detail (members, roles, finance)
// for a single chama / business / contribution group
router.get('/entities/:type/:id', getEntityDetailController);
// Suspending a whole workspace is destructive-adjacent: it locks out every
// member instantly, so it needs the matching directory permission AND a
// fresh step-up — same bar as suspending a user account.
const WORKSPACE_TYPE_PERMISSION = { chama: 'chamas', business: 'businesses', contribution_group: 'contributionGroups', 'contribution-group': 'contributionGroups' };
const requireWorkspaceTypePermission = (req, res, next) => {
  const key = WORKSPACE_TYPE_PERMISSION[String(req.params.type || '').toLowerCase()];
  if (!key) return res.status(400).json({ success: false, message: 'Unknown workspace type' });
  return requireAdminPermission(key)(req, res, next);
};
router.patch('/entities/:type/:id/status', requireWorkspaceTypePermission, requireAdminStepUp, updateWorkspaceStatusController);

// Admin override of a chama membership — used to fix a role assignment
// or hand over the chairperson seat when a term ends
router.patch('/chamas/:chamaId/members/:membershipId', requireAdminPermission('chamas'), updateChamaMemberController);

// Sub-admin management — appointing, rescoping, suspending and demoting
// sub-admins is Super Admin exclusive, full stop. A sub-admin can see the
// roster (so they know who else is on the team / who appointed them) but
// cannot act on it.
router.get('/sub-admins', listSubAdminsController);
router.post('/sub-admins', requireSuperAdmin, requireAdminStepUp, promoteSubAdminController);
router.patch('/sub-admins/:userId', requireSuperAdmin, requireAdminStepUp, updateSubAdminPermissionsController);
router.post('/sub-admins/:userId/suspend', requireSuperAdmin, requireAdminStepUp, suspendSubAdminController);
router.post('/sub-admins/:userId/reinstate', requireSuperAdmin, requireAdminStepUp, reinstateSubAdminController);
router.delete('/sub-admins/:userId', requireSuperAdmin, requireAdminStepUp, demoteSubAdminController);

// Workspace Requests — the Onboarding console. Viewing the queue and
// deciding on it both require the `onboarding` permission (Onboarding and
// Operations categories carry it by default; Super Admin always does).
router.get('/workspace-requests', requireAdminPermission('onboarding'), listWorkspaceRequestsController);
router.get('/public-giving/reports', requireAdminPermission('onboarding'), listPublicGivingReportsController);
router.post('/public-giving/:groupId/review', requireAdminPermission('onboarding'), reviewPublicGivingReportsController);
router.get('/workspace-requests/:requestId', requireAdminPermission('onboarding'), getWorkspaceRequestController);
router.patch('/workspace-requests/:requestId', requireAdminPermission('onboarding'), updateWorkspaceRequestController);
router.post('/workspace-requests/:requestId/approve', requireAdminPermission('onboarding'), approveWorkspaceRequestController);
router.post('/workspace-requests/:requestId/reject', requireAdminPermission('onboarding'), rejectWorkspaceRequestController);

// Feature changes requested by a chama's chairperson/treasurer. Registered
// after /workspace-requests/:requestId so the static segment is never shadowed.
router.get('/workspace-module-requests', requireAdminPermission('onboarding'), listModuleChangeRequestsController);
router.post('/workspace-module-requests/:requestId/approve', requireAdminPermission('onboarding'), approveModuleChangeController);
router.post('/workspace-module-requests/:requestId/reject', requireAdminPermission('onboarding'), rejectModuleChangeController);
router.get('/workspace-modules/chamas', requireAdminPermission('onboarding'), listFeatureManagedChamasController);
router.put('/workspace-modules/chamas/:chamaId', requireAdminPermission('onboarding'), configureChamaFeaturesController);

// Workspace templates: per family+type starting module sets, plus the
// bulk-apply roll-out to existing workspaces (dry-run by default).
router.get('/workspace-templates', requireAdminPermission('onboarding'), listWorkspaceTemplatesController);
router.post('/workspace-templates/seed', requireAdminPermission('onboarding'), requireAdminStepUp, seedWorkspaceTemplatesController);
router.put('/workspace-templates/:family/:type', requireAdminPermission('onboarding'), requireAdminStepUp, updateWorkspaceTemplateController);
router.get('/workspace-templates/apply/preview', requireAdminPermission('onboarding'), previewWorkspaceTemplateApplyController);
router.post('/workspace-templates/apply', requireAdminPermission('onboarding'), requireAdminStepUp, applyWorkspaceTemplateController);
router.post('/workspace-templates/rollback', requireAdminPermission('onboarding'), requireAdminStepUp, rollbackWorkspaceTemplateController);

// Chama (organisation) KYC queue.
router.get('/chama-kyc', requireAdminPermission('onboarding'), listChamaKycController);
router.get('/chama-kyc/:chamaId', requireAdminPermission('onboarding'), getChamaKycController);
router.post('/chama-kyc/:chamaId/review', requireAdminPermission('onboarding'), reviewChamaKycController);

// Platform-wide switches: maintenance mode + registration toggle.
// Readable by any admin, writable only by Super Admin with step-up.
router.get('/platform-settings', getPlatformSettingsController);
router.put('/platform-settings', requireSuperAdmin, requireAdminStepUp, updatePlatformSettingsController);

// Data export (CSV). Users list needs the users permission; financial
// exports need finance.
router.get('/export/users.csv', requireAdminPermission('users'), exportUsersCsvController);
router.get('/export/transactions.csv', requireAdminPermission('finance'), exportTransactionsCsvController);
router.get('/export/contributions.csv', requireAdminPermission('finance'), exportContributionsCsvController);

// Platform dispute mediation — visibility + intervention across all workspaces.
router.get('/disputes', requireAdminPermission('chamas'), listAdminDisputesController);
router.patch('/disputes/:disputeId', requireAdminPermission('chamas'), updateAdminDisputeController);

// Read-only "view as user" — issues a 15-minute token that auth.middleware
// restricts to GET/HEAD. Step-up required; admin accounts can't be targets.
router.post('/users/:userId/impersonate', requireAdminPermission('users'), requireAdminStepUp, startImpersonationController);

export default router;
