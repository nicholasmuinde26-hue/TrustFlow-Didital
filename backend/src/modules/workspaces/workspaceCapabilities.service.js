import AppError from '../../utils/AppError.js';
import mongoose from 'mongoose';
import Chama from '../../models/Chama.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import ContributionGroup from '../../models/ContributionGroup.js';
import ContributionGroupMember from '../../models/ContributionGroupMember.js';
import Business from '../../models/Business.js';
import BusinessStaff from '../../models/BusinessStaff.js';
import { getEnabledModules } from '../../constants/workspaceModules.constants.js';
import SHARED_ROLES from '../../../../shared/roles.json' with { type: 'json' };

export async function getWorkspaceCapabilitiesService({ workspaceId, userId }) {
  if (!mongoose.Types.ObjectId.isValid(workspaceId)) {
    throw new AppError('Invalid workspace ID', 400);
  }

  // 1. Business Workspace Check
  const business = await Business.findById(workspaceId).lean();
  if (business) {
    let role = 'staff';
    let isOwner = false;
    if (business.owner_type === 'chama') {
      const membership = await ChamaMembership.findOne({
        chama_id: business.owner_id,
        user_id: userId,
        status: 'active'
      }).lean();
      if (!membership) throw new AppError('Access denied', 403);
      role = membership.role;
    } else {
      isOwner = String(business.owner_id || business.created_by) === String(userId);
      if (!isOwner) {
        const staff = await BusinessStaff.findOne({
          business_id: business._id,
          user_id: userId,
          status: 'active'
        }).lean();
        if (!staff) throw new AppError('Access denied', 403);
        role = staff.role || 'staff';
      } else {
        role = 'owner';
      }
    }

    return {
      workspaceId: String(business._id),
      workspaceType: 'business',
      role,
      modules: ['pos', 'inventory', 'sales', 'reports'],
      allowedActions: isOwner || role === 'owner' || role === 'manager'
        ? ['create_sale', 'manage_inventory', 'view_reports']
        : ['create_sale'],
      lockedModules: [],
      billing: {
        status: 'active',
        plan: 'business_pro',
        isReadOnly: false,
      },
      navigation: {
        visibleTabs: ['home', 'money', 'business', 'me'],
      }
    };
  }

  // 2. Chama or Contribution Group Check
  const [chamaMember, groupMember] = await Promise.all([
    ChamaMembership.findOne({ chama_id: workspaceId, user_id: userId, status: 'active' }).lean(),
    ContributionGroupMember.findOne({ contribution_group_id: workspaceId, user_id: userId, status: 'active' }).lean(),
  ]);

  const type = chamaMember ? 'chama' : groupMember ? 'contribution-group' : null;
  if (!type) throw new AppError('You do not have access to this workspace', 403);

  const role = (chamaMember ? chamaMember.role : groupMember.role) || 'member';
  const isOfficial = SHARED_ROLES.capabilitiesOfficials.includes(role.toLowerCase());
  const isTreasurer = ['treasurer'].includes(role.toLowerCase());

  let enabledModules = [];
  let billingStatus = 'active';
  let plan = 'standard';
  let isReadOnly = false;
  // The membership check can't tell burial chamas apart (they share the
  // ChamaMembership model), so resolve the real workspace type from the
  // document — clients key burial-specific UI off workspaceType.
  let resolvedType = type;

  if (type === 'chama') {
    const chama = await Chama.findById(workspaceId).lean();
    if (!chama) throw new AppError('Workspace not found', 404);
    if (chama.chama_type === 'burial') resolvedType = 'burial-chama';
    
    // Resolve active modules
    enabledModules = chama.modules || getEnabledModules(chama) || ['finance_core', 'contributions', 'loans', 'members'];
    billingStatus = chama.subscription?.status || 'active';
    plan = chama.subscription?.plan || 'chama_standard';
    isReadOnly = ['grace_period_expired', 'past_due_locked', 'cancelled'].includes(billingStatus);
  } else {
    const group = await ContributionGroup.findById(workspaceId).lean();
    if (!group) throw new AppError('Workspace not found', 404);
    enabledModules = group.modules || ['contributions', 'members', 'announcements'];
  }

  // Determine allowed actions based on role and server authority
  const allowedActions = ['view_wallet', 'view_statements', 'pay_contribution_stk'];
  if (enabledModules.includes('loans')) {
    allowedActions.push('request_loan');
    if (isOfficial) allowedActions.push('approve_loan', 'reject_loan');
  }
  if (isOfficial) {
    allowedActions.push('manage_members', 'approve_join_requests', 'publish_announcements', 'create_poll');
  }
  if (isTreasurer) {
    allowedActions.push('record_contribution', 'initiate_member_stk', 'approve_withdrawals', 'view_full_books');
  }

  return {
    workspaceId: String(workspaceId),
    workspaceType: resolvedType,
    role,
    isOfficial,
    modules: enabledModules,
    allowedActions,
    lockedModules: isReadOnly ? enabledModules : [],
    billing: {
      status: billingStatus,
      plan,
      isReadOnly,
    },
    navigation: {
      visibleTabs: ['home', 'money', 'chama', 'inbox', 'me'],
      showOfficialDesk: isOfficial,
    }
  };
}
