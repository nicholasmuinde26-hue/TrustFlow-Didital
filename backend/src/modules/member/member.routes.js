import express from 'express';

import {
  addMemberController,
  bulkImportMembersController,
  getMemberController,
  updateMemberRoleController,
  updateMemberStatusController,
  removeMemberController,
  transferTreasurerController,
  updateMemberProfileController,
  reorderPayoutPositionsController,
  getChamaJoinRequestsController,
  assessMemberExitController,
  initiateMemberExitController,
  completeMemberExitController,
  listMemberExitQueueController,
  listMyMemberExitsController,
  decideMemberExitController,
  cancelMemberExitController,
  getMembersOverviewController
} from './member.controller.js';

import {
  protect
} from '../../middleware/auth.middleware.js';

import {
  requireChamaMember,
  requireChamaTreasurerOrChairperson,
  requireChamaChairperson
} from '../../middleware/chama.middleware.js';

import { applyPrivacyToField } from '../../middleware/privacyWall.middleware.js';

import {
  requireLeadershipSession,
  requireLeadershipStepUp,
  STEP_UP_ACTIONS
} from '../../middleware/leadershipSession.middleware.js';

import {
  requirePermission,
  requireResourceOwnership
} from '../../middleware/permission.middleware.js';

import {
  attestMemberController,
  revokeAttestationController,
  listMemberVouchesController,
} from '../verification/vouch.controller.js';


// ========================================
// ROUTER
// ========================================

const router =
  express.Router();

router.get('/:chamaId/members-overview', protect, requireChamaMember, getMembersOverviewController);


// ========================================
// ADD MEMBER TO CHAMA
// ========================================
//
// POST
// /api/v1/chamas/:chamaId/members
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Treasurer or Chairperson
//
// Body:
//
// {
//   "phone": "0712345678",
//   "name": "John Doe" (optional)
// }
//
// OR
//
// {
//   "userId": "USER_OBJECT_ID"
// }
//
// The authenticated User is taken from:
//
// req.user._id
//
// The phone number or userId in the request body
// represents the User being added.
//
// Service layer independently verifies
// the actor's Chama membership and role.
//
// ========================================

// Member management now lives exclusively behind the Leadership Desk,
// so these mutations require an unlocked desk in addition to the role.
// The read routes below deliberately do NOT — every member can browse
// the directory.
router.post(
  '/:chamaId/members',
  protect,
  requireChamaMember,
  requireChamaTreasurerOrChairperson,
  requireLeadershipSession,
  requirePermission('members.create'),
  addMemberController
);

// Bulk onboarding from a CSV (or a JSON rows array). Same gates as the
// single add - treasurer/chairperson inside an unlocked Leadership
// Desk - because it creates memberships at scale.
router.post(
  '/:chamaId/members/bulk-import',
  protect,
  requireChamaMember,
  requireChamaTreasurerOrChairperson,
  requireLeadershipSession,
  requirePermission('members.create'),
  bulkImportMembersController
);


// ========================================
// TRANSFER TREASURER ROLE
// ========================================
//
// PATCH
// /api/v1/chamas/:chamaId/members/transfer-treasurer
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Chairperson
//    (Treasurer cannot change member roles)
//
// Body:
//
// {
//   "newTreasurerMemberId":
//   "MEMBERSHIP_OBJECT_ID"
// }
//
// IMPORTANT:
//
// newTreasurerMemberId is the
// ChamaMembership document ID.
//
// It is NOT the User ID.
//
// The service layer independently verifies
// that the actor is the Treasurer or
// Chairperson, and separately looks up
// whichever membership currently holds the
// Treasurer role to demote.
//
// This route is intentionally placed BEFORE
// the dynamic :memberId routes.
//
// ========================================

router.patch(
  '/:chamaId/members/transfer-treasurer',
  protect,
  requireChamaMember,
  requireChamaTreasurerOrChairperson,
  requireLeadershipStepUp(STEP_UP_ACTIONS.CHANGE_MEMBER_ROLE),
  requirePermission('roles.assign'),
  transferTreasurerController
);


// ========================================
// REORDER PAYOUT POSITIONS
// (MGR ROTATION ARRANGEMENT)
// ========================================
//
// PATCH
// /api/v1/chamas/:chamaId/members/payout-order
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Treasurer or Chairperson
//
// Body:
//
// {
//   "order": [
//     "MEMBERSHIP_OBJECT_ID_POSITION_1",
//     "MEMBERSHIP_OBJECT_ID_POSITION_2",
//     ...
//   ]
// }
//
// This route is intentionally placed BEFORE
// the dynamic :memberId routes, same as
// transfer-treasurer above.
//
// ========================================

router.patch(
  '/:chamaId/members/payout-order',
  protect,
  requireChamaMember,
  requireChamaTreasurerOrChairperson,
  requirePermission('settings.manage'),
  reorderPayoutPositionsController
);


// ========================================
// GET PENDING JOIN REQUESTS
// ========================================
//
// GET
// /api/v1/chamas/:chamaId/members/join-requests
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Treasurer or Chairperson
//
// IMPORTANT: declared BEFORE the dynamic '/:memberId' GET route below
// — otherwise Express would treat "join-requests" as a :memberId value.
//
// ========================================

router.get(
  '/:chamaId/members/join-requests',
  protect,
  requireChamaMember,
  requireChamaTreasurerOrChairperson,
  requirePermission('members.view'),
  getChamaJoinRequestsController
);


// ========================================
// GET MEMBER BY ID
// ========================================
//
// GET
// /api/v1/chamas/:chamaId/members/:memberId
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
//
// IMPORTANT:
//
// memberId is the ChamaMembership
// document ID.
//
// It is NOT the User ID.
//
// ========================================

router.get(
  '/:chamaId/members/:memberId',
  protect,
  requireChamaMember,
  requirePermission('members.view'),
  applyPrivacyToField('member'),
  getMemberController
);


// ========================================
// UPDATE MEMBER ROLE
// ========================================
//
// PATCH
// /api/v1/chamas/:chamaId/members/:memberId/role
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Chairperson
//    (Treasurer cannot change member roles)
//
// Body:
//
// {
//   "role": "auditor"
// }
//
// Allowed roles:
//
// member
// treasurer
// auditor
//
// ========================================

// Handing someone the Treasurer or Chairperson seat is how an attacker
// would make their access permanent, so this is one of the few actions
// that asks for the PIN again even inside an unlocked desk.
router.patch(
  '/:chamaId/members/:memberId/role',
  protect,
  requireChamaMember,
  requireChamaTreasurerOrChairperson,
  requireLeadershipStepUp(STEP_UP_ACTIONS.CHANGE_MEMBER_ROLE),
  requirePermission('roles.assign'),
  applyPrivacyToField('member'),
  updateMemberRoleController
);


// ========================================
// UPDATE MEMBER PROFILE
// ========================================
//
// PATCH
// /api/v1/chamas/:chamaId/members/:memberId/profile
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be EITHER:
//    - the member themselves, OR
//    - the Treasurer or Chairperson
//
// Permission between "self" and "manager" is
// resolved in the service layer (updateMemberProfile),
// since it depends on whose membership memberId
// points to, not just the actor's own role — so
// no requireChamaTreasurerOrChairperson gate here.
//
// Body (all optional):
//
// {
//   "name": "Jane Doe",
//   "phone": "0712345678",
//   "email": "jane@example.com",
//   "id_number": "12345678",
//   "avatar_url": "data:image/png;base64,..."
// }
//
// ========================================

router.patch(
  '/:chamaId/members/:memberId/profile',
  protect,
  requireChamaMember,
  requireResourceOwnership('members.update', 'memberId'),
  applyPrivacyToField('member'),
  updateMemberProfileController
);


// ========================================
// UPDATE MEMBER STATUS
// ========================================
//
// PATCH
// /api/v1/chamas/:chamaId/members/:memberId/status
//
// Requirements:
//
// 1.User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Treasurer or Chairperson
//
// Body:
//
// {
//   "status": "suspended"
// }
//
// Allowed statuses:
//
// active
// inactive
// suspended
// removed
//
// ========================================

router.patch(
  '/:chamaId/members/:memberId/status',
  protect,
  requireChamaMember,
  requireChamaChairperson,
  requireLeadershipSession,
  requirePermission('members.suspend'),
  updateMemberStatusController
);


// ========================================
// REMOVE MEMBER FROM CHAMA
// ========================================
//
// PATCH
// /api/v1/chamas/:chamaId/members/:memberId/remove
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Treasurer or Chairperson
//
// IMPORTANT:
//
// This is a SOFT DELETE.
//
// The membership document is NOT physically
// deleted from MongoDB.
//
// Instead:
//
// status = "removed"
// payout_position = null
//
// This preserves historical records.
//
// ========================================

router.get(
  '/:chamaId/members/:memberId/exit-assessment',
  protect,
  requireChamaMember,
  assessMemberExitController
);

router.get('/:chamaId/member-exits/mine', protect, requireChamaMember, listMyMemberExitsController);
router.get('/:chamaId/member-exits', protect, requireChamaMember, requireLeadershipSession, listMemberExitQueueController);
router.post('/:chamaId/member-exits/:exitRequestId/decision', protect, requireChamaMember, requireLeadershipSession, decideMemberExitController);
router.post('/:chamaId/member-exits/:exitRequestId/cancel', protect, requireChamaMember, cancelMemberExitController);

router.post(
  '/:chamaId/members/:memberId/exit',
  protect,
  requireChamaMember,
  initiateMemberExitController
);

router.post(
  '/:chamaId/member-exits/:exitRequestId/disburse',
  protect,
  requireChamaMember,
  requireLeadershipSession,
  completeMemberExitController
);

router.patch(
  '/:chamaId/members/:memberId/remove',
  protect,
  requireChamaMember,
  requireChamaChairperson,
  requireLeadershipSession,
  removeMemberController
);


// ========================================
// VERIFICATION VOUCHING (L2 "vouched")
// ========================================
//
// POST   /:chamaId/members/:memberId/attest
//        Vouch for a member — counts toward their L2 level in this
//        workspace. Attester: active member + bound device (L1),
//        monthly cap, no self-vouch, no juniors.
//
// GET    /:chamaId/members/:memberId/attestations
//        Transparency list of live + revoked vouches.
//
// POST   /:chamaId/attestations/:attestationId/revoke
//        Attester or workspace official revokes a vouch; the subject's
//        level drops automatically since only live attestations count.
//

router.post(
  '/:chamaId/members/:memberId/attest',
  protect,
  requireChamaMember,
  attestMemberController
);

router.get(
  '/:chamaId/members/:memberId/attestations',
  protect,
  requireChamaMember,
  listMemberVouchesController
);

router.post(
  '/:chamaId/attestations/:attestationId/revoke',
  protect,
  requireChamaMember,
  revokeAttestationController
);


// ========================================
// EXPORT ROUTER
// ========================================

export default router;
