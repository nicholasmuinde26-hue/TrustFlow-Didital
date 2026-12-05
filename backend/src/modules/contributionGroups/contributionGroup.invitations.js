import mongoose from 'mongoose';

import User from '../../models/User.js';
import ContributionGroup from '../../models/ContributionGroup.js';
import ContributionGroupMember from '../../models/ContributionGroupMember.js';
import ContributionGroupInvitation from '../../models/ContributionGroupInvitation.js';

import AppError from '../../utils/AppError.js';

import { createAuditLog } from '../../services/audit.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';

import { validateObjectId } from './contributionGroup.shared.js';

// ========================================
// INVITE USER TO CONTRIBUTION GROUP
// ========================================
//
// BUSINESS RULES:
//
// 1. Only an authenticated group manager
//    can reach this service.
//
// 2. The target user must exist.
//
// 3. The group must exist.
//
// 4. The group must be active.
//
// 5. A user cannot be invited if they are
//    already an active member.
//
// 6. A user cannot have multiple pending
//    invitations for the same group.
//
// 7. The invitation is created as:
//
//       status: pending
//
// 8. The user does NOT become a member yet.
//
// Membership is created only after the
// invited user accepts the invitation.
//
// ========================================

export const inviteUserToContributionGroup = async ({

  actorUserId,

  groupId,

  invitedUserId,

  message,

  expiresAt

}) => {

  // ======================================
  // 1. VALIDATE ACTOR USER ID
  // ======================================

  validateObjectId(

    actorUserId,

    'inviting user ID'

  );


  // ======================================
  // 2. VALIDATE GROUP ID
  // ======================================

  validateObjectId(

    groupId,

    'contribution group ID'

  );


  // ======================================
  // 3. VALIDATE INVITED USER ID
  // ======================================

  validateObjectId(

    invitedUserId,

    'invited user ID'

  );


  // ======================================
  // 4. FIND CONTRIBUTION GROUP
  // ======================================

  const group =

    await ContributionGroup
      .findById(

        groupId

      )
      .select(

        '_id name created_by status'

      );


  if (

    !group

  ) {

    throw new AppError(

      'Contribution group not found',

      404

    );

  }


  // ======================================
  // 5. VERIFY GROUP IS ACTIVE
  // ======================================

  if (

    group.status !==
    'active'

  ) {

    throw new AppError(

      'Members cannot be invited to an inactive contribution group',

      400

    );

  }


  // ======================================
  // 6. VERIFY INVITED USER EXISTS
  // ======================================

  const invitedUser =

    await User
      .findById(

        invitedUserId

      )
      .select(

        '_id name phone status'

      )
      .lean();


  if (

    !invitedUser

  ) {

    throw new AppError(

      'The user you are trying to invite does not exist',

      404

    );

  }


  // ======================================
  // 7. VERIFY USER ACCOUNT IS ACTIVE
  // ======================================

  if (

    invitedUser.status !==
    'active'

  ) {

    throw new AppError(

      'The user you are trying to invite is not active',

      400

    );

  }


  // ======================================
  // 8. PREVENT SELF-INVITATION
  // ======================================

  if (

    String(invitedUserId) ===
    String(actorUserId)

  ) {

    throw new AppError(

      'You cannot invite yourself to a contribution group',

      400

    );

  }


  // ======================================
  // 9. CHECK EXISTING MEMBERSHIP
  // ======================================

  const existingMembership =

    await ContributionGroupMember
      .findOne({

        user_id:

          invitedUserId,

        contribution_group_id:

          groupId,

        status:

          'active'

      })
      .lean();


  if (

    existingMembership

  ) {

    throw new AppError(

      'This user is already an active member of the contribution group',

      409

    );

  }


  // ======================================
  // 10. CHECK EXISTING PENDING INVITATION
  // ======================================

  const existingInvitation =

    await ContributionGroupInvitation
      .findOne({

        contribution_group_id:

          groupId,

        invited_user_id:

          invitedUserId,

        status:

          'pending'

      })
      .lean();


  if (

    existingInvitation

  ) {

    throw new AppError(

      'This user already has a pending invitation to this contribution group',

      409

    );

  }


  // ======================================
  // 11. VALIDATE EXPIRATION DATE
  // ======================================

  let parsedExpiresAt = null;


  if (

    expiresAt

  ) {

    parsedExpiresAt =

      new Date(

        expiresAt

      );


    if (

      Number.isNaN(

        parsedExpiresAt.getTime()

      )

    ) {

      throw new AppError(

        'Invalid invitation expiration date',

        400

      );

    }


    // ====================================
    // EXPIRATION MUST BE IN THE FUTURE
    // ====================================

    if (

      parsedExpiresAt <=
      new Date()

    ) {

      throw new AppError(

        'Invitation expiration date must be in the future',

        400

      );

    }

  }


  // ======================================
  // 12. CREATE INVITATION
  // ======================================

  let invitation;


  try {

    invitation =

      await ContributionGroupInvitation.create({

        contribution_group_id:

          groupId,

        invited_user_id:

          invitedUserId,

        invited_by:

          actorUserId,

        status:

          'pending',

        message:

          message?.trim() || null,

        expires_at:

          parsedExpiresAt

      });

  } catch (error) {

    // ====================================
    // DUPLICATE PENDING INVITATION
    // ====================================

    if (

      error?.code ===
      11000

    ) {

      throw new AppError(

        'This user already has a pending invitation to this contribution group',

        409

      );

    }


    throw error;

  }


  // ======================================
  // 13. POPULATE INVITATION
  // ======================================

  await invitation.populate([

    {

      path:

        'contribution_group_id',

      select:

        'name status created_by'

    },

    {

      path:

        'invited_user_id',

      select:

        'name phone status'

    },

    {

      path:

        'invited_by',

      select:

        'name phone status'

    }

  ]);


  // ======================================
  // 14. CREATE AUDIT LOG
  // ======================================

  try {

    await createAuditLog({

      actorUserId,

      scopeType:

        'CONTRIBUTION_GROUP',

      contributionGroupId:

        groupId,

      action:

        AUDIT_ACTIONS.CONTRIBUTION_GROUP_MEMBER_INVITED,

      resourceType:

        'ContributionGroupInvitation',

      resourceId:

        invitation._id,

      before:

        null,

      after: {

        contributionGroupId:

          groupId,

        invitedUserId:

          invitedUserId,

        invitedBy:

          actorUserId,

        status:

          'pending'

      },

      metadata: {

        invitationId:

          invitation._id

      }

    });

  } catch (error) {

    // ====================================
    // AUDIT FAILURE
    // ====================================
    //
    // The invitation has already been
    // created.
    //
    // Do not delete it silently.
    //
    // ====================================

    console.error(

      'Invitation created but audit logging failed:',

      error

    );

  }


  // ======================================
  // 15. RETURN RESULT
  // ======================================

  return {

    invitation

  };

};

// ========================================
// GET MY CONTRIBUTION GROUP INVITATIONS
// ========================================
//
// Returns invitations received by the
// authenticated user.
//
// The authenticated user is taken from:
//
//     actorUserId
//
// Users can only see their own invitations.
//
// ========================================

export const getMyContributionGroupInvitations = async ({

  actorUserId,

  status

}) => {

  // ======================================
  // 1. VALIDATE USER ID
  // ======================================

  validateObjectId(

    actorUserId,

    'user ID'

  );


  // ======================================
  // 2. BUILD QUERY
  // ======================================

  const query = {

    invited_user_id:

      actorUserId

  };


  // ======================================
  // 3. OPTIONAL STATUS FILTER
  // ======================================
  //
  // Example:
  //
  // GET /invitations?status=pending
  //
  // ======================================

  if (

    status

  ) {

    const allowedStatuses = [

      'pending',

      'accepted',

      'declined',

      'cancelled',

      'expired'

    ];


    if (

      !allowedStatuses.includes(

        status

      )

    ) {

      throw new AppError(

        'Invalid invitation status',

        400

      );

    }


    query.status = status;

  }


  // ======================================
  // 4. FIND INVITATIONS
  // ======================================

  const invitations =

    await ContributionGroupInvitation

      .find(

        query

      )

      .populate(

        'contribution_group_id',

        'name description type status visibility event_date location created_by'

      )

      .populate(

        'invited_by',

        'name phone status'

      )

      .sort({

        createdAt:

          -1

      });


  // ======================================
  // 5. RETURN RESULT
  // ======================================

  return {

    invitations,

    total:

      invitations.length

  };

};

// ========================================
// ACCEPT CONTRIBUTION GROUP INVITATION
// ========================================
//
// BUSINESS FLOW:
//
// 1. Find invitation
// 2. Verify invitation belongs to user
// 3. Verify invitation is pending
// 4. Verify group exists
// 5. Verify group is active
// 6. Check existing membership
// 7. Create active member
// 8. Mark invitation as accepted
//
// ========================================

export const acceptContributionGroupInvitation = async ({

  invitationId,

  actorUserId

}) => {

  // ======================================
  // 1. VALIDATE INVITATION ID
  // ======================================

  if (

    !invitationId ||

    !mongoose.Types.ObjectId.isValid(

      invitationId

    )

  ) {

    throw new AppError(

      'Invalid invitation ID',

      400

    );

  }


  // ======================================
  // 2. VALIDATE USER ID
  // ======================================

  if (

    !actorUserId ||

    !mongoose.Types.ObjectId.isValid(

      actorUserId

    )

  ) {

    throw new AppError(

      'Invalid user ID',

      400

    );

  }


  // ======================================
  // 3. FIND INVITATION
  // ======================================

  const invitation =

    await ContributionGroupInvitation.findOne({

      _id:

        invitationId,

      invited_user_id:

        actorUserId

    });


  // ======================================
  // 4. INVITATION NOT FOUND
  // ======================================

  if (

    !invitation

  ) {

    throw new AppError(

      'Invitation not found',

      404

    );

  }


  // ======================================
  // 5. CHECK INVITATION STATUS
  // ======================================

  if (

    invitation.status !==

    'pending'

  ) {

    throw new AppError(

      `This invitation has already been ${invitation.status}`,

      409

    );

  }


  // ======================================
  // 6. CHECK INVITATION EXPIRATION
  // ======================================

  if (

    invitation.expires_at &&

    new Date() >

    invitation.expires_at

  ) {

    invitation.status =

      'expired';

    invitation.responded_at =

      new Date();

    await invitation.save();


    throw new AppError(

      'This invitation has expired',

      410

    );

  }


  // ======================================
  // 7. FIND CONTRIBUTION GROUP
  // ======================================

  const group =

    await ContributionGroup.findOne({

      _id:

        invitation.contribution_group_id,

      status:

        'active'

    });


  // ======================================
  // 8. GROUP NOT AVAILABLE
  // ======================================

  if (

    !group

  ) {

    throw new AppError(

      'This contribution group is no longer active',

      409

    );

  }


  // ======================================
  // 9. CHECK EXISTING MEMBERSHIP
  // ======================================

  const existingMembership =

    await ContributionGroupMember.findOne({

      user_id:

        actorUserId,

      contribution_group_id:

        group._id

    });


  // ======================================
  // 10. ALREADY A MEMBER
  // ======================================

  if (

    existingMembership

  ) {

    if (

      existingMembership.status ===

      'active'

    ) {

      throw new AppError(

        'You are already an active member of this contribution group',

        409

      );

    }


    // ====================================
    // RESTORE REMOVED MEMBERSHIP
    // ====================================
    //
    // If the user was previously removed,
    // we can reactivate the existing
    // membership instead of creating a
    // duplicate record.
    //
    // ====================================

    if (

      existingMembership.status ===

      'removed'

    ) {

      existingMembership.status =

        'active';

      existingMembership.role =

        'member';

      existingMembership.joined_at =

        new Date();

      existingMembership.invited_by =

        invitation.invited_by;

      await existingMembership.save();

    }

    else {

      throw new AppError(

        'You already have a membership record for this contribution group',

        409

      );

    }

  }

  else {

    // ====================================
    // 11. CREATE MEMBERSHIP
    // ====================================

    await ContributionGroupMember.create({

      user_id:

        actorUserId,

      contribution_group_id:

        group._id,

      role:

        'member',

      status:

        'active',

      joined_at:

        new Date(),

      invited_by:

        invitation.invited_by

    });

  }


  // ======================================
  // 12. ACCEPT INVITATION
  // ======================================

  invitation.status =

    'accepted';

  invitation.responded_at =

    new Date();


  await invitation.save();


  // ======================================
  // 13. RETURN RESULT
  // ======================================

  const membership =

    await ContributionGroupMember.findOne({

      user_id:

        actorUserId,

      contribution_group_id:

        group._id

    });


  return {

    invitation,

    membership,

    group

  };

};

// ========================================
// DECLINE CONTRIBUTION GROUP INVITATION
// ========================================
//
// Only the invited user can decline their
// own invitation. No membership is created.
//
// ========================================

export const declineContributionGroupInvitation = async ({

  invitationId,

  actorUserId

}) => {

  if (
    !invitationId ||
    !mongoose.Types.ObjectId.isValid(invitationId)
  ) {
    throw new AppError('Invalid invitation ID', 400);
  }

  if (
    !actorUserId ||
    !mongoose.Types.ObjectId.isValid(actorUserId)
  ) {
    throw new AppError('Invalid user ID', 400);
  }

  const invitation = await ContributionGroupInvitation.findOne({
    _id: invitationId,
    invited_user_id: actorUserId
  });

  if (!invitation) {
    throw new AppError('Invitation not found', 404);
  }

  if (invitation.status !== 'pending') {
    throw new AppError(`This invitation has already been ${invitation.status}`, 409);
  }

  invitation.status = 'declined';
  invitation.responded_at = new Date();
  await invitation.save();

  return { invitation };

};
