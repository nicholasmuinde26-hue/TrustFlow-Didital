import ContributionGroup from '../../models/ContributionGroup.js';
import ContributionGroupMember from '../../models/ContributionGroupMember.js';

import AppError from '../../utils/AppError.js';

import { createAuditLog } from '../../services/audit.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';

import {
  ALLOWED_GROUP_TYPES,
  ALLOWED_VISIBILITY,
  validateObjectId,
} from './contributionGroup.shared.js';

// ========================================
// UPDATE CONTRIBUTION GROUP
// ========================================

export const updateContributionGroup = async ({

  groupId,

  actorUserId,

  name,

  description,

  type,

  event_date,

  location,

  visibility

}) => {

  validateObjectId(

    groupId,

    'contribution group ID'

  );


  validateObjectId(

    actorUserId,

    'user ID'

  );


  // ======================================
  // 1. FIND GROUP
  // ======================================

  const group =

    await ContributionGroup.findById(

      groupId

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
  // 2. ONLY ACTIVE GROUPS CAN BE UPDATED
  // ======================================

  if (

    group.status !==

    'active'

  ) {

    throw new AppError(

      'Only active contribution groups can be updated',

      409

    );

  }


  // ======================================
  // 3. VERIFY MANAGER
  // ======================================

  const membership =

    await ContributionGroupMember.findOne({

      user_id:

        actorUserId,

      contribution_group_id:

        groupId,

      status:

        'active'

    });


  if (

    !membership ||

    ![

      'organizer',

      'co_organizer'

    ].includes(

      membership.role

    )

  ) {

    throw new AppError(

      'Only the organizer or co-organizer can update this contribution group',

      403

    );

  }


  // ======================================
  // 4. STORE BEFORE STATE
  // ======================================

  const before = {

    name:

      group.name,

    description:

      group.description,

    type:

      group.type,

    event_date:

      group.event_date,

    location:

      group.location,

    visibility:

      group.visibility,

    verification: {
      status: group.verification?.status,
      level: group.verification?.level,
      public_giving_enabled: group.verification?.public_giving_enabled === true,
    }

  };


  // ======================================
  // 5. UPDATE PROVIDED FIELDS
  // ======================================

  if (

    name !== undefined

  ) {

    if (

      typeof name !== 'string' ||

      name.trim().length < 2

    ) {

      throw new AppError(

        'Contribution group name must contain at least 2 characters',

        400

      );

    }

    group.name =

      name.trim();

  }


  if (

    description !== undefined

  ) {

    group.description =

      description?.trim() || null;

  }


  if (

    type !== undefined

  ) {

    if (

      !ALLOWED_GROUP_TYPES.includes(

        type

      )

    ) {

      throw new AppError(

        'Invalid contribution group type',

        400

      );

    }

    group.type =

      type;

  }


  if (

    event_date !== undefined

  ) {

    if (

      event_date === null

    ) {

      group.event_date =

        null;

    }

    else {

      const parsedDate =

        new Date(

          event_date

        );


      if (

        Number.isNaN(

          parsedDate.getTime()

        )

      ) {

        throw new AppError(

          'Invalid event date',

          400

        );

      }


      group.event_date =

        parsedDate;

    }

  }


  if (

    location !== undefined

  ) {

    group.location =

      location?.trim() || null;

  }


  if (

    visibility !== undefined

  ) {

    if (

      !ALLOWED_VISIBILITY.includes(

        visibility

      )

    ) {

      throw new AppError(

        'Invalid contribution group visibility',

        400

      );

    }

    group.visibility =

      visibility;

  }

  const fundraiserIdentityChanged = before.name !== group.name || before.description !== group.description || before.type !== group.type || before.visibility !== group.visibility;
  if (fundraiserIdentityChanged && group.verification?.status === 'verified') {
    group.verification.status = 'pending';
    group.verification.level = 'members';
    group.verification.public_giving_enabled = false;
    group.verification.verified_by = null;
    group.verification.verified_at = null;
    group.verification.expires_at = null;
  }


  // ======================================
  // 6. SAVE
  // ======================================

  await group.save();


  // ======================================
  // 7. AUDIT
  // ======================================

  await createAuditLog({

    actorUserId,

    scopeType:

      'CONTRIBUTION_GROUP',

    contributionGroupId:

      group._id,

    action:

      AUDIT_ACTIONS.CONTRIBUTION_GROUP_UPDATED,

    resourceType:

      'ContributionGroup',

    resourceId:

      group._id,

    before,

    after: {

      name:

        group.name,

      description:

        group.description,

      type:

        group.type,

      event_date:

        group.event_date,

      location:

        group.location,

      visibility:

        group.visibility,
      verification: {
        status: group.verification?.status,
        level: group.verification?.level,
        public_giving_enabled: group.verification?.public_giving_enabled === true,
      }

    }

  });


  await group.populate(

    'created_by',

    'name phone status'

  );


  return {

    group

  };

};

// ========================================
// UPDATE CONTRIBUTION GROUP STATUS
// ========================================

export const updateContributionGroupStatus = async ({

  groupId,

  actorUserId,

  status

}) => {

  validateObjectId(

    groupId,

    'contribution group ID'

  );


  validateObjectId(

    actorUserId,

    'user ID'

  );


  const allowedStatuses = [

    'active',

    'completed',

    'cancelled',

    'archived'

  ];


  if (

    !allowedStatuses.includes(

      status

    )

  ) {

    throw new AppError(

      'Invalid contribution group status',

      400

    );

  }


  // ======================================
  // 1. FIND GROUP
  // ======================================

  const group =

    await ContributionGroup.findById(

      groupId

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
  // 2. VERIFY PRIMARY ORGANIZER
  // ======================================

  if (

    group.created_by.toString() !==

    actorUserId.toString()

  ) {

    throw new AppError(

      'Only the primary organizer can change the contribution group status',

      403

    );

  }


  // ======================================
  // 3. PREVENT NO-OP
  // ======================================

  if (

    group.status ===

    status

  ) {

    throw new AppError(

      `Contribution group is already ${status}`,

      409

    );

  }


  // ======================================
  // 4. PREVENT ARCHIVED MODIFICATION
  // ======================================

  if (

    group.status ===

    'archived'

  ) {

    throw new AppError(

      'An archived contribution group cannot be modified',

      409

    );

  }


  // ======================================
  // 5. VALIDATE TRANSITION
  // ======================================

  const validTransitions = {

    active: [

      'completed',

      'cancelled',

      'archived'

    ],

    completed: [

      'archived'

    ],

    cancelled: [

      'archived'

    ]

  };


  if (

    !validTransitions[

      group.status

    ]?.includes(

      status

    )

  ) {

    throw new AppError(

      `Cannot change contribution group status from ${group.status} to ${status}`,

      409

    );

  }


  // ======================================
  // 6. STORE BEFORE STATE
  // ======================================

  const previousStatus =

    group.status;


  // ======================================
  // 7. UPDATE STATUS
  // ======================================

  group.status =

    status;


  await group.save();


  // ======================================
  // 8. DETERMINE AUDIT ACTION
  // ======================================

  const auditActions = {

    completed:

      AUDIT_ACTIONS.CONTRIBUTION_GROUP_COMPLETED,

    cancelled:

      AUDIT_ACTIONS.CONTRIBUTION_GROUP_CANCELLED,

    archived:

      AUDIT_ACTIONS.CONTRIBUTION_GROUP_ARCHIVED

  };


  // ======================================
  // 9. AUDIT
  // ======================================

  await createAuditLog({

    actorUserId,

    scopeType:

      'CONTRIBUTION_GROUP',

    contributionGroupId:

      group._id,

    action:

      auditActions[

        status

      ],

    resourceType:

      'ContributionGroup',

    resourceId:

      group._id,

    before: {

      status:

        previousStatus

    },

    after: {

      status:

        group.status

    }

  });


  // ======================================
  // 10. RETURN
  // ======================================

  await group.populate(

    'created_by',

    'name phone status'

  );


  return {

    group

  };

};
