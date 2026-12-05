import mongoose from 'mongoose';

import User from '../../models/User.js';
import ContributionGroup from '../../models/ContributionGroup.js';

import AppError from '../../utils/AppError.js';

// ========================================
// ALLOWED GROUP TYPES
// ========================================

const ALLOWED_GROUP_TYPES = [

  'party',

  'wedding',

  'graduation',

  'funeral',

  'birthday',

  'emergency',

  'fundraiser',

  'community',

  'other'

];


// ========================================
// ALLOWED VISIBILITY TYPES
// ========================================

const ALLOWED_VISIBILITY = [

  'private',

  'invite_only',

  'public'

];


// ========================================
// VALIDATE OBJECT ID
// ========================================

const validateObjectId = (

  value,

  fieldName

) => {

  if (

    !value ||

    !mongoose.Types.ObjectId.isValid(
      value
    )

  ) {

    throw new AppError(

      `Invalid ${fieldName}`,

      400

    );

  }

};


// ========================================
// VALIDATE GROUP CREATOR
// ========================================
//
// PRIMARY BUSINESS RULE
//
// The ONLY source of truth for whether a
// user already owns an active contribution
// group is:
//
//     ContributionGroup.created_by
//
// We DO NOT check:
//
//     ContributionGroupMember.role
//
// because membership is only a representation
// of the user's relationship with a group.
//
// BUSINESS RULES:
//
// User A creates Group 1
//     -> allowed
//
// User A creates Group 2 while Group 1 active
//     -> rejected
//
// User A joins Group 2 as member
//     -> allowed
//
// User A joins Group 3 as co_organizer
//     -> allowed
//
// User A creates another group after their
// first group becomes completed/cancelled/
// archived
//     -> allowed
//
// ========================================

const validateGroupCreator = async (

  userId

) => {

  // ======================================
  // 1. VALIDATE USER ID
  // ======================================

  validateObjectId(

    userId,

    'user ID'

  );


  // ======================================
  // 2. FIND EXISTING ACTIVE GROUP
  // ======================================
  //
  // IMPORTANT:
  //
  // This is the ONLY application-level
  // organizer ownership check.
  //
  // We query ContributionGroup.created_by.
  //
  // We do NOT query ContributionGroupMember.
  //
  // ======================================

  const existingGroup =

    await ContributionGroup
      .findOne({

        created_by:
          userId,

        status:
          'active'

      })
      .select(

        '_id name status created_by'

      )
      .lean();


  // ======================================
  // 3. DEBUG LOG
  // ======================================

  console.log(

    '\n========================================'

  );

  console.log(

    'GROUP CREATOR VALIDATION'

  );

  console.log(

    'User ID:',

    userId

  );

  console.log(

    'Existing Active Group:',

    existingGroup

  );

  console.log(

    '========================================\n'

  );


  // ======================================
  // 4. BLOCK SECOND ACTIVE GROUP
  // ======================================

  const creatorUser = await User.findById(userId);
  const isSystemAdmin =
    creatorUser?.systemRole === 'super_admin' ||
    creatorUser?.systemRole === 'sub_admin';

  if (!isSystemAdmin && existingGroup) {
    throw new AppError(
      `You already have an active contribution group: ${existingGroup.name}`,
      409
    );
  }

};

export {
  ALLOWED_GROUP_TYPES,
  ALLOWED_VISIBILITY,
  validateObjectId,
  validateGroupCreator,
};
