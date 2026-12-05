import ContributionGroup from '../../models/ContributionGroup.js';
import ContributionGroupMember from '../../models/ContributionGroupMember.js';

import AppError from '../../utils/AppError.js';
import { getPublicGroupPreviewByJoinCode as getSharedPublicGroupPreviewByJoinCode } from '../../shared/contributions-core/publicGroupPreview.js';

import { validateObjectId } from './contributionGroup.shared.js';

// ========================================
// GET SINGLE CONTRIBUTION GROUP
// ========================================
//
// Returns:
//
// 1. Group details
// 2. Primary organizer / creator
// 3. Current user's membership
// 4. Total active member count
//
// ========================================

export const getContributionGroupById = async ({

  groupId,

  actorUserId

}) => {

  // ======================================
  // 1. VALIDATE GROUP ID
  // ======================================

  validateObjectId(

    groupId,

    'contribution group ID'

  );


  // ======================================
  // 2. VALIDATE USER ID
  // ======================================

  validateObjectId(

    actorUserId,

    'user ID'

  );


  // ======================================
  // 3. FIND GROUP
  // ======================================

  const group =

    await ContributionGroup

      .findById(

        groupId

      )

      .populate(

        'created_by',

        'name phone status'

      );


  // ======================================
  // 4. GROUP NOT FOUND
  // ======================================

  if (

    !group

  ) {

    throw new AppError(

      'Contribution group not found',

      404

    );

  }


  // ======================================
  // 5. FIND CURRENT USER MEMBERSHIP
  // ======================================

  const membership =

    await ContributionGroupMember

      .findOne({

        user_id:

          actorUserId,

        contribution_group_id:

          groupId

      });


  // ======================================
  // 6. COUNT ACTIVE MEMBERS
  // ======================================

  const memberCount =

    await ContributionGroupMember

      .countDocuments({

        contribution_group_id:

          groupId,

        status:

          'active'

      });


  // ======================================
  // 7. RETURN
  // ======================================

  return {

    group,

    membership,

    memberCount

  };

};

// ========================================
// GET MY CONTRIBUTION GROUPS
// ========================================
//
// Returns all active groups where the
// authenticated user has an active
// membership.
//
// Roles:
// - organizer
// - co_organizer
// - member
//
// ========================================

export const getMyContributionGroups = async ({

  actorUserId

}) => {

  // ======================================
  // 1. VALIDATE USER
  // ======================================

  validateObjectId(

    actorUserId,

    'user ID'

  );


  // ======================================
  // 2. FIND ACTIVE MEMBERSHIPS
  // ======================================

  const memberships =

    await ContributionGroupMember

      .find({

        user_id:

          actorUserId,

        status:

          'active'

      })

      .populate({

        path:

          'contribution_group_id',

        populate: {

          path:

            'created_by',

          select:

            'name phone status'

        }

      })

      .sort({

        createdAt:

          -1

      });


  // ======================================
  // 3. FORMAT RESULTS
  // ======================================

  const groups =

    memberships

      .filter(

        membership =>

          membership.contribution_group_id

      )

      .map(

        membership => ({

          group:

            membership.contribution_group_id,

          membership: {

            _id:

              membership._id,

            role:

              membership.role,

            status:

              membership.status,

            joined_at:

              membership.joined_at

          }

        })

      );


  // ======================================
  // 4. RETURN
  // ======================================

  return {

    groups,

    total:

      groups.length

  };

};


// ========================================
// PUBLIC GROUP PREVIEW BY JOIN CODE
// ========================================

export const getPublicGroupPreviewByJoinCode = (joinCode, options = {}) => getSharedPublicGroupPreviewByJoinCode(joinCode, options);
