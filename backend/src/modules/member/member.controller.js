import {
  addMemberToChama,
  bulkImportMembers,
  getMemberById,
  updateMemberRole,
  updateMemberStatus,
  removeMemberFromChama,
  transferTreasurerRole,
  updateMemberProfile,
  reorderPayoutPositions,
  getChamaJoinRequests,
  assessMemberExit,
  initiateMemberExit,
  completeMemberExit
} from './member.service.js';

import AppError from '../../utils/AppError.js';
import { PROFILE_UPDATE_FIELDS } from '../../utils/Userprofile.js';
import { filterResponseData } from '../../middleware/privacyWall.middleware.js';
import { listExitQueue, listMyExits, decideMemberExit, cancelMemberExit, notifyExitRequested, notifyExitDecision, getMembersOverview } from './memberGovernance.service.js';
import ChamaMembership from '../../models/ChamaMembership.js';


// ========================================
// ADD MEMBER TO CHAMA
// ========================================

export const addMemberController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId
    } = req.params;

    // Authenticated User performing action
    const actorUserId =
      req.user._id;

    // Validate body
    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body)
    ) {
      throw new AppError(
        'Request body is required',
        400
      );
    }

    const {
      phone,
      name,
      userId
    } = req.body;

    // Allow phone, name, and userId
    const allowedFields = [
      'phone',
      'name',
      'userId'
    ];

    const receivedFields =
      Object.keys(req.body);

    const unexpectedFields =
      receivedFields.filter(
        (field) =>
          !allowedFields.includes(field)
      );

    if (
      unexpectedFields.length > 0
    ) {
      throw new AppError(
        `Unexpected field(s): ${unexpectedFields.join(', ')}`,
        400
      );
    }

    // Ensure at least phone or userId is provided
    if (!phone && !userId) {
      throw new AppError(
        'Either phone number or user ID is required',
        400
      );
    }

    // Service independently verifies:
    // actor exists
    // actor is active
    // actor is Chama member
    // actor is Treasurer
    // target user exists by phone/userId
    const membership =
      await addMemberToChama({
        chamaId,
        actorUserId,
        phone,
        name,
        userId
      });

    res.status(201).json({
      success: true,
      message:
        'Member added to Chama successfully',
      data: {
        member: membership
      }
    });

  } catch (error) {
    next(error);
  }
};


// ========================================
// GET PENDING JOIN REQUESTS
// ========================================
//
// GET /api/v1/chamas/:chamaId/members/join-requests
//
// Requirements:
//
// 1. User must be authenticated
// 2. User must be an active Chama member
// 3. User must be the Treasurer or Chairperson
//
// Approving/declining a request reuses the existing status endpoint:
// PATCH /:chamaId/members/:memberId/status  { "status": "active" }    -> approve
// PATCH /:chamaId/members/:memberId/status  { "status": "removed" }   -> decline
//
// ========================================

export const getChamaJoinRequestsController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId
    } = req.params;

    const actorUserId =
      req.user._id;

    const requests =
      await getChamaJoinRequests({
        chamaId,
        actorUserId
      });

    res.status(200).json({
      success: true,
      data: {
        requests
      }
    });

  } catch (error) {
    next(error);
  }
};


// ========================================
// GET MEMBER BY ID
// ========================================

// ========================================
// BULK IMPORT MEMBERS (CSV)
// ========================================
//
// POST /api/v1/chamas/:chamaId/members/bulk-import
//
// Body: { "csv": "name,phone\nJane,0712..." }
//    or { "members": [{ "name": "...", "phone": "..." }] }
//
// Every row runs through the same addMemberToChama path as the
// single-add endpoint; the response reports per-row outcomes so the
// treasurer can fix and re-import only the failures.
// ========================================

export const bulkImportMembersController = async (
  req,
  res,
  next
) => {
  try {
    const { chamaId } = req.params;
    const actorUserId = req.user._id;

    const { csv, members } = req.body || {};

    const result = await bulkImportMembers({
      chamaId,
      actorUserId,
      csv: typeof csv === 'string' ? csv : undefined,
      members: Array.isArray(members) ? members : undefined
    });

    res.status(201).json({
      success: true,
      message: `Imported ${result.added} of ${result.total} members`,
      data: result
    });

  } catch (error) {
    next(error);
  }
};

export const getMemberController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId,
      memberId
    } = req.params;

    // Authenticated User requesting data
    const actorUserId =
      req.user._id;

    const membership =
      await getMemberById({
        chamaId,
        memberId,
        actorUserId
      });

    // Apply privacy wall to member data
    const filteredMember = await filterResponseData(membership, req, {
      maskSensitive: true,
      includeMetadata: false
    });

    res.status(200).json({
      success: true,
      data: {
        member: filteredMember
      }
    });

  } catch (error) {
    next(error);
  }
};


// ========================================
// UPDATE MEMBER ROLE
// ========================================

export const updateMemberRoleController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId,
      memberId
    } = req.params;

    // Authenticated User performing action
    const actorUserId =
      req.user._id;

    // Validate body
    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body)
    ) {
      throw new AppError(
        'Request body is required',
        400
      );
    }

    const {
      role
    } = req.body;

    // Only role is allowed
    const allowedFields = [
      'role'
    ];

    const receivedFields =
      Object.keys(req.body);

    const unexpectedFields =
      receivedFields.filter(
        (field) =>
          !allowedFields.includes(field)
      );

    if (
      unexpectedFields.length > 0
    ) {
      throw new AppError(
        `Unexpected field(s): ${unexpectedFields.join(', ')}`,
        400
      );
    }

    const membership =
      await updateMemberRole({
        chamaId,
        memberId,
        actorUserId,
        role
      });

    // Apply privacy wall to member data
    const filteredMember = await filterResponseData(membership, req, {
      maskSensitive: true,
      includeMetadata: false
    });

    res.status(200).json({
      success: true,
      message:
        'Member role updated successfully',
      data: {
        member: filteredMember
      }
    });

  } catch (error) {
    next(error);
  }
};


// ========================================
// UPDATE MEMBER STATUS
// ========================================

export const updateMemberStatusController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId,
      memberId
    } = req.params;

    // Authenticated User performing action
    const actorUserId =
      req.user._id;

    // Validate body
    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body)
    ) {
      throw new AppError(
        'Request body is required',
        400
      );
    }

    const {
      status
    } = req.body;

    // Only status is allowed
    const allowedFields = [
      'status'
    ];

    const receivedFields =
      Object.keys(req.body);

    const unexpectedFields =
      receivedFields.filter(
        (field) =>
          !allowedFields.includes(field)
      );

    if (
      unexpectedFields.length > 0
    ) {
      throw new AppError(
        `Unexpected field(s): ${unexpectedFields.join(', ')}`,
        400
      );
    }

    const membership =
      await updateMemberStatus({
        chamaId,
        memberId,
        actorUserId,
        status
      });

    // Apply privacy wall to member data
    const filteredMember = await filterResponseData(membership, req, {
      maskSensitive: true,
      includeMetadata: false
    });

    res.status(200).json({
      success: true,
      message:
        'Member status updated successfully',
      data: {
        member: filteredMember
      }
    });

  } catch (error) {
    next(error);
  }
};


// ========================================
// MEMBER EXIT / WITHDRAWAL PROCESS
// ========================================

export const assessMemberExitController = async (req, res, next) => {
  try {
    if (String(req.membership?._id) !== String(req.params.memberId) && !['chairperson', 'treasurer', 'secretary'].includes(req.membership?.role)) {
      throw new AppError('You may only view your own exit assessment.', 403);
    }
    const result = await assessMemberExit({ chamaId: req.params.chamaId, memberId: req.params.memberId });
    return res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const initiateMemberExitController = async (req, res, next) => {
  try {
    const result = await initiateMemberExit({
      chamaId: req.params.chamaId,
      memberId: req.params.memberId,
      actorUserId: req.user._id,
      reason: req.body?.reason || '',
    });
    if (result?.exitRequest) {
      try {
        const target = await ChamaMembership.findById(req.params.memberId).populate('user_id', 'name').lean();
        await notifyExitRequested({ exit: result.exitRequest, memberName: target.user_id?.name || 'A member', initiatorMembershipId: req.membership?._id });
      } catch (notificationError) {
        console.error('[member-exit] request notification failed:', notificationError.message);
      }
    }
    return res.status(202).json({ success: true, message: 'Member exit process initiated. Financial clearance and approvals are required before any savings are disbursed.', data: result });
  } catch (error) { next(error); }
};

export const completeMemberExitController = async (req, res, next) => {
  try {
    const result = await completeMemberExit({
      chamaId: req.params.chamaId,
      exitRequestId: req.params.exitRequestId,
      actorUserId: req.user._id,
      disbursement_method: req.body?.disbursement_method,
      external_reference: req.body?.external_reference || null,
    });
    await notifyExitDecision({ exit: result, decision: 'disbursed' });
    return res.status(200).json({ success: true, message: 'Member savings refund disbursed and membership closed.', data: result });
  } catch (error) { next(error); }
};

export const listMemberExitQueueController = async (req, res, next) => {
  try {
    const result = await listExitQueue({ chamaId: req.params.chamaId, actorUserId: req.user._id, scope: req.query.scope || 'open' });
    return res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const listMyMemberExitsController = async (req, res, next) => {
  try {
    const result = await listMyExits({ chamaId: req.params.chamaId, actorUserId: req.user._id });
    return res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const decideMemberExitController = async (req, res, next) => {
  try {
    const result = await decideMemberExit({ chamaId: req.params.chamaId, exitRequestId: req.params.exitRequestId, actorUserId: req.user._id, decision: req.body?.decision, comment: req.body?.comment || '' });
    return res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const cancelMemberExitController = async (req, res, next) => {
  try {
    const result = await cancelMemberExit({ chamaId: req.params.chamaId, exitRequestId: req.params.exitRequestId, actorUserId: req.user._id });
    return res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const getMembersOverviewController = async (req, res, next) => {
  try {
    const result = await getMembersOverview({ chamaId: req.params.chamaId, actorUserId: req.user._id });
    return res.status(200).json({ success: true, data: result });
  } catch (error) { next(error); }
};

// ========================================
// REMOVE MEMBER FROM CHAMA
// ========================================

export const removeMemberController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId,
      memberId
    } = req.params;

    // Authenticated User performing action
    const actorUserId =
      req.user._id;

    const membership =
      await removeMemberFromChama({
        chamaId,
        memberId,
        actorUserId
      });

    // Apply privacy wall to member data
    const filteredMember = await filterResponseData(membership, req, {
      maskSensitive: true,
      includeMetadata: false
    });

    res.status(200).json({
      success: true,
      message:
        'Member removed from Chama successfully',
      data: {
        member: filteredMember
      }
    });

  } catch (error) {
    next(error);
  }
};


// ========================================
// UPDATE MEMBER PROFILE
// ========================================
//
// PATCH /api/v1/chamas/:chamaId/members/:memberId/profile
//
// Allowed actors:
//
// 1. The member themselves
// 2. The Chama Treasurer or Chairperson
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

export const updateMemberProfileController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId,
      memberId
    } = req.params;

    const actorUserId =
      req.user._id;

    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body)
    ) {
      throw new AppError(
        'Request body is required',
        400
      );
    }

    const receivedFields =
      Object.keys(req.body);

    const unexpectedFields =
      receivedFields.filter(
        (field) =>
          !PROFILE_UPDATE_FIELDS.includes(field)
      );

    if (
      unexpectedFields.length > 0
    ) {
      throw new AppError(
        `Unexpected field(s): ${unexpectedFields.join(', ')}`,
        400
      );
    }

    const membership =
      await updateMemberProfile({
        chamaId,
        memberId,
        actorUserId,
        updates: req.body
      });

    // Apply privacy wall to member data
    const filteredMember = await filterResponseData(membership, req, {
      maskSensitive: true,
      includeMetadata: false
    });

    res.status(200).json({
      success: true,
      message:
        'Member profile updated successfully',
      data: {
        member: filteredMember
      }
    });

  } catch (error) {
    next(error);
  }
};

// ========================================
// TRANSFER TREASURER ROLE
// ========================================

export const transferTreasurerController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId
    } = req.params;

    const actorUserId =
      req.user._id;

    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body)
    ) {
      throw new AppError(
        'Request body is required',
        400
      );
    }

    const {
      newTreasurerMemberId
    } = req.body;

    const allowedFields = [
      'newTreasurerMemberId'
    ];

    const receivedFields =
      Object.keys(req.body);

    const unexpectedFields =
      receivedFields.filter(
        (field) =>
          !allowedFields.includes(field)
      );

    if (
      unexpectedFields.length > 0
    ) {
      throw new AppError(
        `Unexpected field(s): ${unexpectedFields.join(', ')}`,
        400
      );
    }

    const result =
      await transferTreasurerRole({
        chamaId,
        actorUserId,
        newTreasurerMemberId
      });

    res.status(200).json({
      success: true,
      message:
        'Treasurer role transferred successfully',
      data: {
        previousTreasurer:
          result.previousTreasurer,
        newTreasurer:
          result.newTreasurer
      }
    });

  } catch (error) {
    next(error);
  }
};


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
//     "MEMBERSHIP_ID_FOR_POSITION_1",
//     "MEMBERSHIP_ID_FOR_POSITION_2",
//     ...
//   ]
// }
//
// IMPORTANT:
//
// order[] holds ChamaMembership document IDs,
// NOT User IDs, and must include every
// currently active member exactly once.
//
// ========================================

export const reorderPayoutPositionsController = async (
  req,
  res,
  next
) => {
  try {
    const {
      chamaId
    } = req.params;

    const actorUserId =
      req.user._id;

    if (
      !req.body ||
      typeof req.body !== 'object' ||
      Array.isArray(req.body)
    ) {
      throw new AppError(
        'Request body is required',
        400
      );
    }

    const {
      order
    } = req.body;

    const allowedFields = [
      'order'
    ];

    const receivedFields =
      Object.keys(req.body);

    const unexpectedFields =
      receivedFields.filter(
        (field) =>
          !allowedFields.includes(field)
      );

    if (
      unexpectedFields.length > 0
    ) {
      throw new AppError(
        `Unexpected field(s): ${unexpectedFields.join(', ')}`,
        400
      );
    }

    const members =
      await reorderPayoutPositions({
        chamaId,
        actorUserId,
        order
      });

    res.status(200).json({
      success: true,
      message:
        'Payout order updated successfully',
      data: {
        members
      }
    });

  } catch (error) {
    next(error);
  }
};
