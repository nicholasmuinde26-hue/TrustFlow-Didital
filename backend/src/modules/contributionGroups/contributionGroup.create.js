import User from '../../models/User.js';
import ContributionGroup from '../../models/ContributionGroup.js';
import ContributionGroupMember from '../../models/ContributionGroupMember.js';
import FinancialAccount from '../../models/FinancialAccount.js';

import AppError from '../../utils/AppError.js';
import { formatPhone } from '../../utils/phone.js';

import { createAuditLog } from '../../services/audit.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';

import {
  ALLOWED_GROUP_TYPES,
  ALLOWED_VISIBILITY,
  validateGroupCreator,
} from './contributionGroup.shared.js';

export const createContributionGroup = async ({
  actorUserId,
  user,
  name,
  description,
  type,
  event_date,
  location,
  visibility,
  organizerInput,
  organizerName,
  organizerPhone,
  organizerEmail,
}) => {
  let resolvedOrganizerId = actorUserId;
  const isAdmin = user?.systemRole === 'super_admin' || user?.systemRole === 'sub_admin';
  const orgQuery = (organizerInput || organizerPhone || organizerEmail || '').trim();

  if (isAdmin && (orgQuery || organizerName)) {
    let clientUser = null;
    if (orgQuery.includes('@')) {
      clientUser = await User.findOne({ email: orgQuery.toLowerCase() });
    } else if (orgQuery) {
      try {
        const formatted = formatPhone(orgQuery);
        clientUser = await User.findOne({ phone: formatted });
      } catch {
        // Soft fail
      }
    }

    if (!clientUser) {
      let phoneVal = null;
      let emailVal = null;
      if (orgQuery.includes('@')) {
        emailVal = orgQuery.toLowerCase();
      } else if (orgQuery) {
        try {
          phoneVal = formatPhone(orgQuery);
        } catch {
          phoneVal = null;
        }
      }
      if (!phoneVal) {
        phoneVal = `2547${Math.floor(10000000 + Math.random() * 89999999)}`;
      }

      clientUser = await User.create({
        name: organizerName || 'Group Organizer',
        phone: phoneVal,
        email: emailVal,
        status: 'unverified',
        isPhoneVerified: false,
        systemRole: 'user',
      });
    }

    resolvedOrganizerId = clientUser._id;
  }

  // ======================================
  // 1. VALIDATE ACTOR (or designated client)
  // ======================================

  if (!isAdmin) {
    await validateGroupCreator(
      resolvedOrganizerId
    );
  }



  // ======================================
  // 2. VALIDATE GROUP NAME
  // ======================================

  if (

    !name ||

    typeof name !== 'string' ||

    name.trim().length < 2

  ) {

    throw new AppError(

      'Contribution group name must contain at least 2 characters',

      400

    );

  }


  // ======================================
  // 3. VALIDATE GROUP TYPE
  // ======================================

  let groupType = (type || 'other').toString().trim().toLowerCase();
  if (groupType === 'standard' || groupType === 'rotational') {
    groupType = 'community';
  }

  if (
    !ALLOWED_GROUP_TYPES.includes(
      groupType
    )
  ) {

    throw new AppError(

      'Invalid contribution group type',

      400

    );

  }


  // ======================================
  // 4. VALIDATE VISIBILITY
  // ======================================

  const groupVisibility =

    visibility || 'invite_only';


  if (

    !ALLOWED_VISIBILITY.includes(

      groupVisibility

    )

  ) {

    throw new AppError(

      'Invalid contribution group visibility',

      400

    );

  }


  // ======================================
  // 5. VALIDATE EVENT DATE
  // ======================================

  let parsedEventDate = null;


  if (

    event_date

  ) {

    parsedEventDate =

      new Date(

        event_date

      );


    if (

      Number.isNaN(

        parsedEventDate.getTime()

      )

    ) {

      throw new AppError(

        'Invalid event date',

        400

      );

    }

  }


  // ======================================
  // 6. CREATE CONTRIBUTION GROUP
  // ======================================
  //
  // The `created_by` field is the primary
  // source of truth for ownership.
  //
  // The unique partial index on:
  //
  //     created_by
  //
  // with:
  //
  //     status = active
  //
  // prevents two active groups from being
  // created by the same user.
  //
  // ======================================

  let group;


  try {

    group =

      await ContributionGroup.create({

        name:

          name.trim(),

        description:

          description?.trim() || null,

        type:
          groupType,

        created_by:
          resolvedOrganizerId,

        status:
          'active',

        visibility:
          groupVisibility,

        event_date:
          parsedEventDate,

        location:
          location?.trim() || null

      });

  } catch (error) {

    // ====================================
    // DUPLICATE ACTIVE CREATOR
    // ====================================
    //
    // This protects against race conditions.
    //
    // Example:
    //
    // Request A checks -> no group
    // Request B checks -> no group
    //
    // Both attempt creation.
    //
    // MongoDB unique partial index ensures
    // only one succeeds.
    //
    // ====================================

    if (
      error?.code === 11000
    ) {
      throw new AppError(
        'The specified organizer already has an active contribution group. A user can create only one active contribution group.',
        409
      );
    }

    throw error;
  }

  // ======================================
  // 7. CREATE ORGANIZER MEMBERSHIP
  // ======================================
  //
  // The client organizer automatically becomes an
  // active organizer MEMBER of the group.
  //
  // IMPORTANT:
  //
  // This membership is NOT used to enforce
  // the one-group ownership rule.
  //
  // Ownership is determined by:
  //
  //     ContributionGroup.created_by
  //
  // ======================================

  let organizerMembership;

  try {
    organizerMembership =
      await ContributionGroupMember.create({
        user_id:
          resolvedOrganizerId,


        contribution_group_id:

          group._id,

        role:

          'organizer',

        status:

          'active',

        joined_at:

          new Date(),

        invited_by:

          null

      });

  } catch (error) {

    // ====================================
    // MEMBERSHIP CREATION FAILED
    // ====================================
    //
    // The group was created successfully,
    // but its required organizer membership
    // failed.
    //
    // We must remove the group to prevent
    // an orphaned ContributionGroup.
    //
    // ====================================

    await ContributionGroup.deleteOne({

      _id:

        group._id

    });


    throw error;

  }


  // ======================================
  // 7b. BOOTSTRAP CHART OF ACCOUNTS
  // ======================================
  //
  // Contribution payments (cash and M-Pesa)
  // are posted against CASH / BANK /
  // MPESA_CLEARING / MEMBER_CONTRIBUTIONS
  // financial accounts. Without this step,
  // the first contribution ever recorded
  // against a new group fails with
  // "<code> account not configured."
  //
  // ======================================

  try {

    await FinancialAccount.bootstrapSystemAccounts({

      owner_type:
        'ContributionGroup',

      owner_id:
        group._id,

      created_by:
        actorUserId

    });

  } catch (error) {

    await ContributionGroupMember.deleteOne({
      _id: organizerMembership._id
    });

    await ContributionGroup.deleteOne({
      _id: group._id
    });

    throw error;

  }


  // ======================================
  // 8. CREATE AUDIT LOG
  // ======================================

  try {

    await createAuditLog({

      actorUserId,

      scopeType:

        'CONTRIBUTION_GROUP',

      contributionGroupId:

        group._id,

      action:

        AUDIT_ACTIONS.CONTRIBUTION_GROUP_CREATED,

      resourceType:

        'ContributionGroup',

      resourceId:

        group._id,

      before:

        null,

      after: {

        name:

          group.name,

        type:

          group.type,

        status:

          group.status,

        visibility:

          group.visibility,

        createdBy:

          group.created_by

      },

      metadata: {

        organizerMembershipId:

          organizerMembership._id

      }

    });

  } catch (error) {

    // ====================================
    // AUDIT FAILURE
    // ====================================
    //
    // At this stage the group and organizer
    // membership already exist.
    //
    // We do NOT delete the group silently
    // because deleting business data after
    // successful creation can cause more
    // serious consistency problems.
    //
    // Log the failure and propagate it.
    //
    // Ideally, this entire operation should
    // later use a MongoDB transaction.
    //
    // ====================================

    console.error(

      'Contribution group created but audit logging failed:',

      error

    );

    throw error;

  }


  // ======================================
  // 9. POPULATE CREATOR
  // ======================================

  await group.populate(

    'created_by',

    'name phone status'

  );


  // ======================================
  // 10. RETURN RESULT
  // ======================================

  return {

    group,

    organizerMembership

  };

};
