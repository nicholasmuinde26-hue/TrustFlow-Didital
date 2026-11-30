import mongoose from 'mongoose';

import Chama from '../models/Chama.js';
import ChamaMembership from '../models/ChamaMembership.js';
import ContributionGroup from '../models/ContributionGroup.js';
import ContributionGroupMember from '../models/ContributionGroupMember.js';
import Business from '../models/Business.js';
import BusinessStaff from '../models/BusinessStaff.js';


import AppError from '../utils/AppError.js';


// ========================================
// GET CHAMA ID FROM REQUEST
// ========================================

const getChamaId = async (req) => {
  if (req.params.chamaId) return req.params.chamaId;
  if (req.params.id) return req.params.id;
  // Finance routes (and any future workspace-scoped routes) are mounted
  // as /workspaces/:workspaceId/... rather than /:chamaId/... — without
  // this, getChamaId() returns null for every finance call,
  // requireChamaMember() throws "Invalid Chama ID", and req.membership
  // never gets attached, so requirePermission() 401s on every request.
  if (req.params.workspaceId) return req.params.workspaceId;
  // Burial pages can be mounted with either a chama id or a profile id.
  // Resolve the profile first so a profile identifier is never mistaken for
  // the chama identifier by the generic membership middleware.
  const burialChamaProfileId =
    req.body?.burial_chama_profile_id || req.query?.burial_chama_profile_id;

  if (burialChamaProfileId && mongoose.Types.ObjectId.isValid(burialChamaProfileId)) {
    const BurialChamaProfile = (await import('../models/BurialChamaProfile.js')).default;
    const profile = await BurialChamaProfile.findById(burialChamaProfileId).lean();
    if (profile?.chama_id) return String(profile.chama_id);
  }

  if (req.body?.chamaId && mongoose.Types.ObjectId.isValid(req.body.chamaId)) return req.body.chamaId;
  if (req.query?.chamaId && mongoose.Types.ObjectId.isValid(req.query.chamaId)) return req.query.chamaId;
  // Generic cross-owner routes (e.g. contribution-plans, which serve
  // Chama, ContributionGroup and Business owners alike) identify the
  // owner as { owner_type, owner_id } rather than chamaId. Without this,
  // getChamaId() returns null for those calls, requireChamaMember() 400s
  // before req.membership is ever attached, and any role-gate chained
  // after it (e.g. requireChamaTreasurerOrChairperson) never even runs.
  if (req.body?.owner_id) return req.body.owner_id;
  if (req.query?.owner_id) return req.query.owner_id;

  if (req.params.roundId && mongoose.Types.ObjectId.isValid(req.params.roundId)) {
    const MgrRound = (await import('../models/MgrRound.js')).default;
    const round = await MgrRound.findById(req.params.roundId).lean();
    if (round) return String(round.chama_id);
  }

  if (req.params.policyId && mongoose.Types.ObjectId.isValid(req.params.policyId)) {
    const MgrPolicy = (await import('../models/MgrPolicy.js')).default;
    const policy = await MgrPolicy.findById(req.params.policyId).lean();
    if (policy) return String(policy.chama_id);
  }

  if (req.params.requestId && mongoose.Types.ObjectId.isValid(req.params.requestId)) {
    const ApprovalRequest = (await import('../models/ApprovalRequest.js')).default;
    const approval = await ApprovalRequest.findById(req.params.requestId).lean();
    if (approval) return String(approval.chama_id);
  }

  if (req.params.committeeId && mongoose.Types.ObjectId.isValid(req.params.committeeId)) {
    const Committee = (await import('../models/Committee.js')).default;
    const committee = await Committee.findById(req.params.committeeId).lean();
    if (committee) return String(committee.chama_id);
  }

  if (req.params.membershipId && mongoose.Types.ObjectId.isValid(req.params.membershipId)) {
    const membership = await ChamaMembership.findById(req.params.membershipId).lean();
    if (membership) return String(membership.chama_id);
  }

  if (req.params.beneficiaryId && mongoose.Types.ObjectId.isValid(req.params.beneficiaryId)) {
    const Beneficiary = (await import('../models/Beneficiary.js')).default;
    const beneficiary = await Beneficiary.findById(req.params.beneficiaryId).lean();
    if (beneficiary) return String(beneficiary.chama_id);
  }

  if (req.params.householdId && mongoose.Types.ObjectId.isValid(req.params.householdId)) {
    const Household = (await import('../models/Household.js')).default;
    const household = await Household.findById(req.params.householdId).lean();
    if (household) return String(household.chama_id);
  }

  if (req.params.caseId && mongoose.Types.ObjectId.isValid(req.params.caseId)) {
    const BurialCase = (await import('../models/BurialCase.js')).default;
    const burialCase = await BurialCase.findById(req.params.caseId).lean();
    if (burialCase) return String(burialCase.chama_id);
  }

  // Burial fundraising and equipment operations use resource IDs on their
  // write routes. Resolve the owning chama before applying member/role guards.
  const burialResourceParams = [
    ['campaignId', '../models/BurialFundraisingCampaign.js', 'default'],
    ['equipmentId', '../models/BurialEquipmentHire.js', 'BurialEquipment'],
    ['bookingId', '../models/BurialEquipmentHire.js', 'BurialEquipmentBooking'],
  ];
  for (const [param, path, exportName] of burialResourceParams) {
    const resourceId = req.params[param];
    if (!resourceId || !mongoose.Types.ObjectId.isValid(resourceId)) continue;
    const module = await import(path);
    const Model = exportName === 'default' ? module.default : module[exportName];
    const resource = await Model.findById(resourceId).select('chama_id').lean();
    if (resource?.chama_id) return String(resource.chama_id);
  }

  if (req.params.waiverId && mongoose.Types.ObjectId.isValid(req.params.waiverId)) {
    const PenaltyWaiver = (await import('../models/PenaltyWaiver.js')).default;
    const waiver = await PenaltyWaiver.findById(req.params.waiverId).lean();
    if (waiver) return String(waiver.chama_id);
  }

  // Contribution payment routes (e.g. POST /contributions for MGR/regular
  // STK pushes) have no :chamaId param at all - the only thing the client
  // sends is the obligationId. Without this, getChamaId() returns null for
  // every caller on that route, requireChamaMember() throws "Invalid Chama
  // ID" before it ever gets a chance to run, and requirePermission() further
  // down the chain fails with "Membership context required" because
  // req.membership was never attached.
  const obligationId = req.params.obligationId || req.body?.obligationId;
  if (obligationId && mongoose.Types.ObjectId.isValid(obligationId)) {
    const ContributionObligation = (await import('../models/ContributionObligation.js')).default;
    const obligation = await ContributionObligation.findById(obligationId).lean();
    if (obligation && String(obligation.owner_type) === 'Chama') {
      return String(obligation.owner_id);
    }
  }

  // Plan-based contribution payments send { planId } with no chamaId: the
  // plan knows which chama it belongs to.
  const bodyPlanId = req.body?.planId;
  if (bodyPlanId && mongoose.Types.ObjectId.isValid(bodyPlanId)) {
    const ContributionPlan = (await import('../models/ContributionPlan.js')).default;
    const plan = await ContributionPlan.findById(bodyPlanId).select('owner_type owner_id').lean();
    if (plan && String(plan.owner_type) === 'Chama') return String(plan.owner_id);
  }

  return null;
};


// ========================================
// VALIDATE AUTHENTICATED USER
// ========================================

const validateAuthenticatedUser = (req) => {

  if (!req.user) {

    throw new AppError(
      'Authentication required',
      401
    );

  }

  if (
    !req.user._id ||
    !mongoose.Types.ObjectId.isValid(
      req.user._id
    )
  ) {

    throw new AppError(
      'Invalid authenticated user',
      401
    );

  }

  return true;

};


// ========================================
// VALIDATE CHAMA CONTEXT
// ========================================

const validateChamaContext = (req) => {

  // --------------------------------------
  // 1. Validate authenticated user
  // --------------------------------------

  validateAuthenticatedUser(req);


  // --------------------------------------
  // 2. Check Chama context
  // --------------------------------------

  if (!req.chama) {

    throw new AppError(
      'Chama context is required',
      500
    );

  }


  // --------------------------------------
  // 3. Check Membership context
  // --------------------------------------

  if (!req.membership) {

    throw new AppError(
      'Chama membership context is required',
      500
    );

  }


  // --------------------------------------
  // 4. Check membership status
  // --------------------------------------

  if (
    req.membership.status !== 'active'
  ) {

    throw new AppError(
      'Your Chama membership is not active',
      403
    );

  }


  // --------------------------------------
  // 5. Ensure membership belongs to Chama
  // --------------------------------------

  if (
    String(req.membership.chama_id) !==
    String(req.chama._id)
  ) {

    throw new AppError(
      'Invalid Chama membership context',
      403
    );

  }


  // --------------------------------------
  // 6. Ensure membership belongs to user
  // --------------------------------------

  if (
    String(req.membership.user_id) !==
    String(req.user._id)
  ) {

    throw new AppError(
      'Invalid authenticated membership context',
      403
    );

  }


  return true;

};


// ========================================
// REQUIRE CHAMA MEMBERSHIP
// ========================================

export const requireChamaMember = async (
  req,
  res,
  next
) => {

  try {

    // --------------------------------------
    // 1. Get Chama ID
    // --------------------------------------

    const chamaId =
      await getChamaId(req);


    // --------------------------------------
    // 2. Validate Chama ID
    // --------------------------------------

    if (
      !chamaId ||
      !mongoose.Types.ObjectId.isValid(
        chamaId
      )
    ) {

      throw new AppError(
        'Invalid Chama ID',
        400
      );

    }


    // --------------------------------------
    // 3. Validate authenticated user
    // --------------------------------------

    validateAuthenticatedUser(req);


    // --------------------------------------
    // 4. Find Chama
    // --------------------------------------

    let chama =
      await Chama.findById(
        chamaId
      );


    if (!chama) {
      // --------------------------------------
      // Fallback A: Check Contribution Group
      // --------------------------------------
      const group = await ContributionGroup.findById(chamaId);
      if (group) {
        // Hard workspace boundary: a client-supplied ID is a filter, not
        // proof of access. The caller must hold an ACTIVE group membership
        // (or be the group creator). Without this, any authenticated user
        // could pass requireChamaMember for a group they don't belong to
        // via workspace-scoped routes (/workspaces/:id/*, owner_id params).
        let groupMember = await ContributionGroupMember.findOne({
          user_id: req.user._id,
          contribution_group_id: group._id,
          status: 'active',
        });

        const isCreator = String(group.created_by) === String(req.user._id);
        if (!groupMember && !isCreator) {
          throw new AppError('You are not a member of this contribution group', 403);
        }

        const isOrganizer = isCreator || ['organizer', 'co_organizer'].includes(groupMember?.role);
        const role = isOrganizer ? "treasurer" : (groupMember?.role || "member");

        req.chama = {
          _id: group._id,
          name: group.name,
          status: "active",
          monthly_savings: 1000,
          created_by: group.created_by,
        };

        req.membership = {
          _id: groupMember?._id || group._id,
          user_id: req.user._id,
          chama_id: group._id,
          role: role,
          status: "active",
        };

        return next();
      }

      // --------------------------------------
      // Fallback B: Check Business Workspace
      // --------------------------------------
      const business = await Business.findById(chamaId);
      if (business) {
        if (business.status === 'suspended') {
          throw new AppError('This business workspace has been suspended', 403);
        }
        const chamaMembership = business.owner_type === 'chama'
          ? await ChamaMembership.findOne({ chama_id: business.owner_id, user_id: req.user._id, status: 'active' }).select('role')
          : null;
        const isOwner = String(business.owner_id || business.created_by) === String(req.user._id);
        const staff = isOwner || business.owner_type === 'chama' ? null : await BusinessStaff.findOne({ business_id: business._id, user_id: req.user._id, status: 'active' }).lean();
        if ((business.owner_type === 'chama' && !chamaMembership) || (business.owner_type !== 'chama' && !isOwner && !staff)) {
          throw new AppError('You are not assigned to this business workspace', 403);
        }
        const chamaCanViewFinance = ['chairperson', 'treasurer', 'auditor'].includes(chamaMembership?.role);
        const role = isOwner ? 'owner' : staff?.role || (chamaCanViewFinance ? 'manager' : chamaMembership?.role || 'member');
        const permissions = staff?.permissions || (chamaCanViewFinance ? ['reports.view'] : []);
        req.businessAccess = { role, permissions };
        req.chama = {
          _id: business._id,
          name: business.name,
          status: "active",
          monthly_savings: 1000,
          created_by: business.created_by,
        };

        req.membership = {
          _id: business._id,
          user_id: req.user._id,
          chama_id: business._id,
          role: business.owner_type === 'chama' ? (chamaCanViewFinance ? 'treasurer' : 'member') : isOwner || staff?.role === 'manager' ? 'treasurer' : 'member',
          status: "active",
        };

        return next();
      }

      throw new AppError(
        'Workspace not found',
        404
      );

    }



    // --------------------------------------
    // 5. Check Chama status
    // --------------------------------------

    if (
      chama.status !== 'active'
    ) {

      throw new AppError(
        'This Chama is not active',
        403
      );

    }


    // --------------------------------------
    // 6. Find user's membership
    // --------------------------------------

    const membership =
      await ChamaMembership.findOne({

        user_id:
          req.user._id,

        chama_id:
          chama._id

      });


    // --------------------------------------
    // 7. Check membership exists
    // --------------------------------------

    if (!membership) {
      if (req.user?.systemRole === 'super_admin' || req.user?.systemRole === 'sub_admin') {
        req.chama = chama;
        req.membership = {
          _id: chama._id,
          user_id: req.user._id,
          chama_id: chama._id,
          role: 'chairperson',
          status: 'active',
          isSystemAdmin: true,
        };
        return next();
      }

      throw new AppError(
        'You are not a member of this Chama',
        403
      );
    }


    // --------------------------------------
    // 8. Check membership status
    // --------------------------------------

    if (
      membership.status !== 'active'
    ) {

      throw new AppError(
        'Your Chama membership is not active',
        403
      );

    }


    // --------------------------------------
    // 9. Attach Chama context
    // --------------------------------------

    req.chama =
      chama;


    // --------------------------------------
    // 10. Attach Membership context
    // --------------------------------------

    req.membership =
      membership;


    // --------------------------------------
    // 11. Continue
    // --------------------------------------

    next();

  } catch (error) {

    next(error);

  }

};


// ========================================
// REQUIRE CHAMA TREASURER
// ========================================

export const requireChamaTreasurer = async (
  req,
  res,
  next
) => {

  try {

    validateChamaContext(req);

    const isSystemAdmin = req.user?.systemRole === 'super_admin' || req.user?.systemRole === 'sub_admin';
    const isCreator = String(req.chama?.created_by) === String(req.user?._id);
    const isAllowedRole = ['treasurer', 'chairperson', 'organizer', 'admin'].includes(req.membership?.role);

    if (
      !isAllowedRole && !isCreator && !isSystemAdmin
    ) {

      throw new AppError(
        'Only the treasurer or authorized official can perform this action',
        403
      );

    }

    // A Chairperson may not operate Treasurer-gated workflows
    // while the Chama has no active Treasurer. This intentionally
    // does not apply to the Members role-assignment endpoint,
    // which remains available so the Chairperson can appoint one.
    if (
      req.membership?.role === 'chairperson' &&
      !isSystemAdmin
    ) {
      const activeTreasurer =
        await ChamaMembership.findOne({
          chama_id: req.chama._id,
          role: 'treasurer',
          status: 'active'
        }).select('_id').lean();

      if (!activeTreasurer) {
        throw new AppError(
          'This Chama cannot operate without an active Treasurer. Please promote an active member to Treasurer before continuing.',
          403
        );
      }
    }


    next();

  } catch (error) {

    next(error);

  }

};


// ========================================
// REQUIRE CHAMA CHAIRPERSON
// ========================================
//
// Used specifically for the payout approval
// gate: the Chairperson must sign off on a
// payout BEFORE the Treasurer is allowed to
// disburse it. This is intentionally
// narrower than requireChamaTreasurerOrChairperson
// — approval is a distinct role from
// disbursement, and letting the Treasurer
// approve their own payout would defeat the
// point of the check.
//
// ========================================

export const requireChamaChairperson = async (
  req,
  res,
  next
) => {

  try {

    validateChamaContext(req);

    const isSystemAdmin = req.user?.systemRole === 'super_admin' || req.user?.systemRole === 'sub_admin';

    if (
      req.membership.role !== 'chairperson' && !isSystemAdmin
    ) {

      throw new AppError(
        'Only the chairperson can perform this action',
        403
      );

    }


    next();

  } catch (error) {

    next(error);

  }

};


// ========================================
// REQUIRE CHAMA TREASURER OR CHAIRPERSON
// ========================================
//
// Used to gate actions that either the
// Treasurer or the Chairperson may perform:
//
// - Updating core Chama settings
// - Managing members (add/remove/status)
// - Changing a member's role
// - Transferring the Treasurer role
//
// ========================================

export const requireChamaTreasurerOrChairperson = async (
  req,
  res,
  next
) => {

  try {

    validateChamaContext(req);

    const isSystemAdmin = req.user?.systemRole === 'super_admin' || req.user?.systemRole === 'sub_admin';

    const allowedRoles = [

      'treasurer',

      'chairperson'

    ];


    if (
      !allowedRoles.includes(
        req.membership.role
      ) && !isSystemAdmin
    ) {

      throw new AppError(
        'Only the treasurer or chairperson can perform this action',
        403
      );

    }


    next();

  } catch (error) {

    next(error);

  }

};


// ========================================
// REQUIRE CHAMA LEADERSHIP OFFICIAL
// ========================================
//
// Broader than requireChamaTreasurerOrChairperson: also admits
// secretary/auditor/committee_member, since these can be required to stand
// in for a recused chairperson or treasurer seat on a 2-of-N approval (see
// payout.service.js / Loanapproval.service.js resolvePayoutApprovalPlan /
// resolveApprovalPlan). This is a coarse route-level gate only — exact
// per-request eligibility (which seat is actually still open, recusal) is
// enforced inside the service.
//
// ========================================

export const requireChamaLeadershipOfficial = async (
  req,
  res,
  next
) => {

  try {

    validateChamaContext(req);

    const isSystemAdmin = req.user?.systemRole === 'super_admin' || req.user?.systemRole === 'sub_admin';

    const allowedRoles = [

      'treasurer',

      'chairperson',

      'secretary',

      'auditor',

      'committee_member'

    ];


    if (
      !allowedRoles.includes(
        req.membership.role
      ) && !isSystemAdmin
    ) {

      throw new AppError(
        'Only a Chama official (chairperson, treasurer, secretary, auditor, or committee member) can perform this action',
        403
      );

    }


    next();

  } catch (error) {

    next(error);

  }

};


// ========================================
// REQUIRE CHAMA AUDITOR
// ========================================

export const requireChamaAuditor = async (
  req,
  res,
  next
) => {

  try {

    validateChamaContext(req);


    if (
      req.membership.role !== 'auditor'
    ) {

      throw new AppError(
        'Only the auditor can perform this action',
        403
      );

    }


    next();

  } catch (error) {

    next(error);

  }

};


// ========================================
// REQUIRE TREASURER OR AUDITOR
// ========================================

export const requireChamaTreasurerOrAuditor = async (
  req,
  res,
  next
) => {

  try {

    validateChamaContext(req);


    const allowedRoles = [

      'treasurer',

      'auditor'

    ];


    if (
      !allowedRoles.includes(
        req.membership.role
      )
    ) {

      throw new AppError(
        'Only the treasurer or auditor can perform this action',
        403
      );

    }


    next();

  } catch (error) {

    next(error);

  }

};

// ========================================
// REQUIRE AUDIT ACCESS
// ========================================
//
// Allows:
//
// 1. Chama Treasurer
// 2. Chama Auditor
//
// This middleware is SELF-CONTAINED.
//
// It does NOT depend on:
//
// requireChamaMember
//
// Instead it:
//
// 1. Validates authenticated user
// 2. Gets Chama ID from request
// 3. Finds Chama
// 4. Verifies Chama is active
// 5. Finds authenticated user's membership
// 6. Verifies membership is active
// 7. Attaches req.chama
// 8. Attaches req.membership
// 9. Verifies Treasurer OR Auditor
//
// ========================================

export const requireAuditAccess = async (
  req,
  res,
  next
) => {

  try {

    // --------------------------------------
    // 1. Get Chama ID
    // --------------------------------------

    const chamaId =
      await getChamaId(req);


    // --------------------------------------
    // 2. Validate Chama ID
    // --------------------------------------

    if (
      !chamaId ||
      !mongoose.Types.ObjectId.isValid(
        chamaId
      )
    ) {

      throw new AppError(
        'Invalid Chama ID',
        400
      );

    }


    // --------------------------------------
    // 3. Validate authenticated User
    // --------------------------------------

    validateAuthenticatedUser(req);


    // --------------------------------------
    // 4. Find Chama
    // --------------------------------------

    const chama =
      await Chama.findById(
        chamaId
      );


    if (!chama) {

      throw new AppError(
        'Chama not found',
        404
      );

    }


    // --------------------------------------
    // 5. Check Chama status
    // --------------------------------------

    if (
      chama.status !== 'active'
    ) {

      throw new AppError(
        'This Chama is not active',
        403
      );

    }


    // --------------------------------------
    // 6. Find authenticated user's
    //    Chama membership
    // --------------------------------------

    const membership =
      await ChamaMembership.findOne({

        user_id:
          req.user._id,

        chama_id:
          chama._id

      });


    // --------------------------------------
    // 7. Check membership exists
    // --------------------------------------

    if (!membership) {

      throw new AppError(
        'You are not a member of this Chama',
        403
      );

    }


    // --------------------------------------
    // 8. Check membership status
    // --------------------------------------

    if (
      membership.status !== 'active'
    ) {

      throw new AppError(
        'Your Chama membership is not active',
        403
      );

    }


    // --------------------------------------
    // 9. Attach Chama context
    // --------------------------------------

    req.chama =
      chama;


    // --------------------------------------
    // 10. Attach Membership context
    // --------------------------------------

    req.membership =
      membership;


    // --------------------------------------
    // 11. Check Audit Access Role
    // --------------------------------------

    const allowedRoles = [

      'treasurer',

      'auditor'

    ];


    if (
      !allowedRoles.includes(
        membership.role
      )
    ) {

      throw new AppError(
        'Only the treasurer or auditor can access audit logs',
        403
      );

    }


    // --------------------------------------
    // 12. Continue
    // --------------------------------------

    next();

  } catch (error) {

    next(error);

  }

};

// ========================================
// REQUIRE GROUP AUDIT ACCESS
// ========================================
//
// Authorization for /:groupId/group-audit-logs.
//
// Contribution Groups are not Chama documents,
// so this is self-contained and does not use
// getChamaId/Chama.findById. It:
//
// 1. Validates authenticated user
// 2. Finds the Contribution Group
// 3. Finds the user's membership in that group
// 4. Allows only the group's creator or a
//    member with role "organizer"
//
// ========================================

export const requireGroupAuditAccess = async (
  req,
  res,
  next
) => {

  try {

    validateAuthenticatedUser(req);

    const { groupId } = req.params;

    if (
      !groupId ||
      !mongoose.Types.ObjectId.isValid(groupId)
    ) {

      throw new AppError(
        'Invalid Group ID',
        400
      );

    }

    const group = await ContributionGroup.findById(groupId);

    if (!group) {

      throw new AppError(
        'Contribution group not found',
        404
      );

    }

    const groupMember = await ContributionGroupMember.findOne({
      user_id: req.user._id,
      contribution_group_id: group._id,
    });

    const isOrganizer =
      String(group.created_by) === String(req.user._id) ||
      groupMember?.role === 'organizer';

    if (!isOrganizer) {

      throw new AppError(
        'Only the group organizer can access audit logs',
        403
      );

    }

    req.group = group;
    req.groupMembership = groupMember;

    next();

  } catch (error) {

    next(error);

  }

};

// ========================================
// REQUIRE SECRETARY OR MANAGER
// ========================================
//
// Allows Chairperson, Treasurer, or Secretary
// for meeting records, announcements, and
// register management.
//
// ========================================

export const requireSecretaryOrManager = async (req, res, next) => {
  try {
    validateChamaContext(req);

    const allowedRoles = ['chairperson', 'treasurer', 'secretary'];

    if (!allowedRoles.includes(req.membership.role)) {
      throw new AppError('Only the chairperson, treasurer, or secretary can perform this action', 403);
    }

    next();
  } catch (error) {
    next(error);
  }
};
