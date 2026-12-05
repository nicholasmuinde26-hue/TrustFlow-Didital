import * as AdminService from './admin.service.js';
import { listOrgKycForAdmin, getOrgKycForAdmin, reviewOrgKyc } from '../chama/index.js';
import {
  listModuleChangeRequestsForAdmin,
  adminDecideModuleChange,
  listChamasForModuleAdmin,
  adminConfigureWorkspaceModules,
  listTemplates,
  seedTemplates,
  updateTemplate,
  previewTemplateApply,
  applyTemplateToWorkspaces,
  rollbackTemplateApply,
} from '../workspaces/index.js';

export const createAdminStepUpController = async (req, res, next) => {
  try {
    const token = await AdminService.createAdminStepUp(req.user._id, req.body.password);
    res.status(200).json({ success: true, data: { token } });
  } catch (error) { next(error); }
};
export const listMyAdminSessionsController = async (req, res, next) => { try { res.json({ success: true, data: await AdminService.listMyAdminSessions(req.user._id) }); } catch (error) { next(error); } };
export const revokeMyAdminSessionController = async (req, res, next) => { try { res.json({ success: true, data: await AdminService.revokeMyAdminSession(req.user._id, req.params.sessionId) }); } catch (error) { next(error); } };

export const getMyAdminProfileController = async (req, res, next) => {
  try {
    const profile = await AdminService.getMyAdminProfile(req.user);
    if (!profile) {
      return res.status(403).json({ success: false, code: 'ADMIN_ACCESS_REQUIRED', message: 'Access denied: Admin privileges required.' });
    }
    res.status(200).json({ success: true, data: profile });
  } catch (error) {
    next(error);
  }
};

export const listAdminCategoriesController = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: AdminService.listAdminCategories() });
  } catch (error) {
    next(error);
  }
};

export const suspendSubAdminController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { reason } = req.body;
    const record = await AdminService.suspendSubAdmin(userId, req.user._id, reason);
    res.status(200).json({ success: true, message: 'Sub-Admin access suspended', data: record });
  } catch (error) {
    next(error);
  }
};

export const reinstateSubAdminController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const record = await AdminService.reinstateSubAdmin(userId, req.user._id);
    res.status(200).json({ success: true, message: 'Sub-Admin access reinstated', data: record });
  } catch (error) {
    next(error);
  }
};

export const getOverviewStatsController = async (req, res, next) => {
  try {
    const stats = await AdminService.getOverviewStats();
    res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

export const getExecutiveOverviewController = async (req, res, next) => {
  try {
    const stats = await AdminService.getExecutiveOverview();
    res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

export const broadcastNotificationController = async (req, res, next) => {
  try {
    const result = await AdminService.broadcastNotification(req.body || {}, req.user);
    res.status(200).json({
      success: true,
      message: `Broadcast sent to ${result.recipients} member${result.recipients === 1 ? '' : 's'}`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updateWorkspaceStatusController = async (req, res, next) => {
  try {
    const { type, id } = req.params;
    const { status, reason } = req.body || {};
    const result = await AdminService.updateWorkspaceStatus(type, id, { status, reason }, req.user);
    res.status(200).json({
      success: true,
      message: `Workspace ${result.changed ? `set to ${status}` : 'already had that status'}`,
      data: result.workspace,
    });
  } catch (error) {
    next(error);
  }
};

export const updateUserStatusController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { status, reason } = req.body || {};
    const result = await AdminService.updateUserStatus(userId, { status, reason }, req.user);
    res.status(200).json({
      success: true,
      message: `User account ${result.changed ? `set to ${status}` : 'already had that status'}`,
      data: result.user,
    });
  } catch (error) {
    next(error);
  }
};

export const listUsersController = async (req, res, next) => {
  try {
    const { query, role, page, limit } = req.query;
    const result = await AdminService.listUsers({ query, role, page, limit });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const listSubAdminsController = async (req, res, next) => {
  try {
    const admins = await AdminService.listSubAdmins();
    res.status(200).json({
      success: true,
      data: admins,
    });
  } catch (error) {
    next(error);
  }
};

export const listAdminActivityController = async (req, res, next) => {
  try {
    const result = await AdminService.listAdminActivity(req.query);
    res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const promoteSubAdminController = async (req, res, next) => {
  try {
    const { userId, permissions, category, notes } = req.body;
    const result = await AdminService.promoteToSubAdmin(userId, permissions, req.user._id, { category, notes });
    res.status(200).json({
      success: true,
      message: `${result.user.name || result.user.phone} is now a Sub-Admin`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updateSubAdminPermissionsController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { permissions, category, notes } = req.body;
    const adminDoc = await AdminService.updateSubAdminPermissions(userId, permissions, req.user._id, { category, notes });
    res.status(200).json({
      success: true,
      message: 'Sub-Admin permissions updated successfully',
      data: adminDoc,
    });
  } catch (error) {
    next(error);
  }
};

export const demoteSubAdminController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const user = await AdminService.demoteSubAdmin(userId, req.user._id);
    res.status(200).json({
      success: true,
      message: `${user.name || user.phone} has been removed from Sub-Admins`,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export const listWorkspaceRequestsController = async (req, res, next) => {
  try {
    const { status } = req.query;
    const requests = await AdminService.listWorkspaceRequests({ status });
    res.status(200).json({
      success: true,
      data: requests,
    });
  } catch (error) {
    next(error);
  }
};

export const listPublicGivingReportsController = async (_req, res, next) => {
  try { res.json({ success: true, data: await AdminService.listPublicGivingReports() }); } catch (error) { next(error); }
};
export const reviewPublicGivingReportsController = async (req, res, next) => {
  try { res.json({ success: true, data: await AdminService.reviewPublicGivingReports(req.params.groupId, req.body, req.user) }); } catch (error) { next(error); }
};

export const getWorkspaceRequestController = async (req, res, next) => {
  try {
    const { requestId } = req.params;
    const request = await AdminService.getWorkspaceRequestById(requestId);
    res.status(200).json({
      success: true,
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

export const updateWorkspaceRequestController = async (req, res, next) => {
  try {
    const { requestId } = req.params;
    const request = await AdminService.updateWorkspaceRequest(requestId, req.body, req.user);
    res.status(200).json({
      success: true,
      message: 'Request details updated',
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

export const approveWorkspaceRequestController = async (req, res, next) => {
  try {
    const { requestId } = req.params;
    // Any edits the admin made in the approval dialog (corrected/added
    // details, extra members) are applied in the same step as approving.
    const request = await AdminService.approveWorkspaceRequest(requestId, req.user, req.body);
    res.status(200).json({
      success: true,
      message: 'Workspace created and request approved successfully',
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

export const getEntityDetailController = async (req, res, next) => {
  try {
    const { type, id } = req.params;
    const detail = await AdminService.getEntityDetail(type, id);
    res.status(200).json({
      success: true,
      data: detail,
    });
  } catch (error) {
    next(error);
  }
};

export const updateChamaMemberController = async (req, res, next) => {
  try {
    const { chamaId, membershipId } = req.params;
    const { role, status } = req.body;
    const detail = await AdminService.updateChamaMemberRole(chamaId, membershipId, { role, status }, req.user);
    res.status(200).json({
      success: true,
      message:
        role === 'chairperson' ? 'Chairperson updated. The previous chairperson is now a member and their Leadership Desk access has been revoked.'
        : role === 'treasurer' ? 'Treasurer updated. The previous treasurer is now a member and their Leadership Desk access has been revoked.'
        : 'Member updated successfully',
      data: detail,
    });
  } catch (error) {
    next(error);
  }
};

export const searchPeopleController = async (req, res, next) => {
  try {
    const { query, page, limit } = req.query;
    const result = await AdminService.searchPeople({ query, page, limit });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const rejectWorkspaceRequestController = async (req, res, next) => {
  try {
    const { requestId } = req.params;
    const { adminNotes } = req.body;
    const request = await AdminService.rejectWorkspaceRequest(requestId, adminNotes, req.user);
    res.status(200).json({
      success: true,
      message: 'Workspace request rejected',
      data: request,
    });
  } catch (error) {
    next(error);
  }
};
// Feature-change requests (turn chama modules on/off), raised from the Leadership Desk.
export const listModuleChangeRequestsController = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await listModuleChangeRequestsForAdmin({ status: req.query.status || 'pending' }) });
  } catch (error) { next(error); }
};

const decideModuleChange = (decision) => async (req, res, next) => {
  try {
    const data = await adminDecideModuleChange({
      requestId: req.params.requestId,
      adminUser: req.user,
      decision,
      note: req.body?.note,
      moduleLabels: req.body?.moduleLabels,
    });
    res.status(200).json({ success: true, data });
  } catch (error) { next(error); }
};
export const approveModuleChangeController = decideModuleChange('approved');
export const rejectModuleChangeController = decideModuleChange('rejected');

export const listFeatureManagedChamasController = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await listChamasForModuleAdmin() });
  } catch (error) { next(error); }
};

export const configureChamaFeaturesController = async (req, res, next) => {
  try {
    const data = await adminConfigureWorkspaceModules({
      chamaId: req.params.chamaId,
      adminUser: req.user,
      modules: req.body?.modules,
      preset: req.body?.preset,
      note: req.body?.note,
      moduleLabels: req.body?.moduleLabels,
      workspaceLabel: req.body?.workspaceLabel,
      organizationFamily: req.body?.organizationFamily,
      organizationType: req.body?.organizationType,
    });
    res.status(200).json({ success: true, data });
  } catch (error) { next(error); }
};

// Workspace templates (per organization family+type starting module sets).
export const listWorkspaceTemplatesController = async (req, res, next) => {
  try { res.json({ success: true, data: await listTemplates() }); } catch (error) { next(error); }
};
export const seedWorkspaceTemplatesController = async (req, res, next) => {
  try { res.json({ success: true, data: await seedTemplates({ adminUserId: req.user?._id }) }); } catch (error) { next(error); }
};
export const updateWorkspaceTemplateController = async (req, res, next) => {
  try {
    res.json({ success: true, data: await updateTemplate({
      family: req.params.family,
      type: req.params.type,
      modules: req.body?.modules,
      adminUser: req.user,
    }) });
  } catch (error) { next(error); }
};
export const previewWorkspaceTemplateApplyController = async (req, res, next) => {
  try {
    res.json({ success: true, data: await previewTemplateApply({
      family: req.query.family || null,
      type: req.query.type || null,
      status: req.query.status || 'active',
    }) });
  } catch (error) { next(error); }
};
export const applyWorkspaceTemplateController = async (req, res, next) => {
  try {
    const data = await applyTemplateToWorkspaces({
      family: req.body?.family || null,
      type: req.body?.type || null,
      status: req.body?.status || 'active',
      allowRemovals: Boolean(req.body?.allowRemovals),
      secondApproverId: req.body?.secondApproverId || null,
      adminUser: req.user,
      dryRun: req.body?.dryRun !== false, // dry-run is the default
      batchSize: Math.min(Math.max(Number(req.body?.batchSize) || 10, 1), 50),
    });
    res.json({ success: true, data });
  } catch (error) { next(error); }
};
export const rollbackWorkspaceTemplateController = async (req, res, next) => {
  try {
    res.json({ success: true, data: await rollbackTemplateApply({
      chamaId: req.body?.chamaId,
      auditLogId: req.body?.auditLogId || null,
      adminUser: req.user,
    }) });
  } catch (error) { next(error); }
};

// Chama (organisation) KYC review. Reuses the onboarding permission: the
// same admins who approve new workspaces verify the group behind them.
export const listChamaKycController = async (req, res, next) => { try { res.json({ success: true, data: await listOrgKycForAdmin(req.query.status) }); } catch (error) { next(error); } };
export const getChamaKycController = async (req, res, next) => { try { res.json({ success: true, data: await getOrgKycForAdmin(req.params.chamaId) }); } catch (error) { next(error); } };
export const reviewChamaKycController = async (req, res, next) => { try { res.json({ success: true, data: await reviewOrgKyc(req.params.chamaId, req.user._id, req.body?.status, req.body?.reason) }); } catch (error) { next(error); } };

// ========================================
// PLATFORM SETTINGS & DATA EXPORT
// ========================================

export const getPlatformSettingsController = async (req, res, next) => {
  try { res.json({ success: true, data: await AdminService.getPlatformSettingsForAdmin() }); } catch (error) { next(error); }
};

export const updatePlatformSettingsController = async (req, res, next) => {
  try { res.json({ success: true, data: await AdminService.updatePlatformSettingsForAdmin(req.user, req.body || {}) }); } catch (error) { next(error); }
};

const sendCsv = (filename) => (csv) => (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
};

export const exportUsersCsvController = async (req, res, next) => {
  try { await AdminService.exportUsersCsv().then(sendCsv(`chamamanager-users-${Date.now()}.csv`)(req, res)); } catch (error) { next(error); }
};
export const exportTransactionsCsvController = async (req, res, next) => {
  try { await AdminService.exportTransactionsCsv().then(sendCsv(`chamamanager-transactions-${Date.now()}.csv`)(req, res)); } catch (error) { next(error); }
};
export const exportContributionsCsvController = async (req, res, next) => {
  try { await AdminService.exportContributionsCsv().then(sendCsv(`chamamanager-contributions-${Date.now()}.csv`)(req, res)); } catch (error) { next(error); }
};

// ========================================
// DISPUTE MEDIATION
// ========================================

export const listAdminDisputesController = async (req, res, next) => {
  try {
    const { status, chamaId, q, page, limit } = req.query;
    res.json({ success: true, data: await AdminService.listAdminDisputes({ status, chamaId, q, page, limit }) });
  } catch (error) { next(error); }
};

export const updateAdminDisputeController = async (req, res, next) => {
  try {
    const dispute = await AdminService.updateAdminDispute(req.user, req.params.disputeId, req.body || {});
    res.json({ success: true, data: dispute });
  } catch (error) { next(error); }
};

export const startImpersonationController = async (req, res, next) => {
  try {
    res.json({ success: true, data: await AdminService.startImpersonation(req.user, req.params.userId) });
  } catch (error) { next(error); }
};
