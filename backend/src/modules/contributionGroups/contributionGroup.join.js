import ContributionGroup from '../../models/ContributionGroup.js';
import ContributionGroupMember from '../../models/ContributionGroupMember.js';
import ContributionPlan from '../../models/ContributionPlan.js';
import ContributionObligation from '../../models/ContributionObligation.js';
import ContributionPledge from '../../models/ContributionPledge.js';

import AppError from '../../utils/AppError.js';

// ========================================
// JOIN GROUP VIA JOIN CODE (+ OPTIONAL PLEDGE)
// ========================================

export const joinGroupViaJoinCode = async ({ joinCode, userId, pledgedAmount }) => {
  if (!joinCode || typeof joinCode !== 'string') {
    throw new AppError('Join code is required', 400);
  }
  const cleanCode = joinCode.trim().toUpperCase();
  const group = await ContributionGroup.findOne({ join_code: cleanCode });
  if (!group) {
    throw new AppError('Contribution group not found with this join link', 404);
  }

  if (['completed', 'cancelled', 'archived', 'suspended'].includes(group.status)) {
    throw new AppError('This contribution group is no longer active', 409);
  }

  let membership = await ContributionGroupMember.findOne({
    contribution_group_id: group._id,
    user_id: userId
  });

  if (!membership) {
    membership = await ContributionGroupMember.create({
      contribution_group_id: group._id,
      user_id: userId,
      role: 'member',
      status: 'active',
      joined_at: new Date()
    });
  }

  let pledge = null;
  const amount = Number(pledgedAmount);
  if (Number.isFinite(amount) && amount > 0) {
    let plan = await ContributionPlan.findOne({ owner_type: 'ContributionGroup', owner_id: group._id, name: 'Member pledges', status: { $in: ['draft', 'active'] } });
    if (!plan) {
      plan = await ContributionPlan.create({
        owner_type: 'ContributionGroup', owner_id: group._id,
        participant_type: 'ContributionGroupMember', created_by: userId, updated_by: userId,
        name: 'Member pledges', description: 'One-time member pledges for this contribution fund',
        contribution_type: 'free_will', frequency: 'once', start_date: group.start_date || new Date(),
        end_date: group.contribution_end_date || null, is_permanent: !group.contribution_end_date,
        status: 'active', activated_at: new Date(), activated_by: userId
      });
    }

    let existingPledge = await ContributionPledge.findOne({
      contribution_group_id: group._id,
      member_id: membership._id,
      status: { $in: ['pledged', 'partially_paid'] }
    });

    if (!existingPledge) {
      const obligation = await ContributionObligation.create({
        plan_id: plan._id,
        owner_type: 'ContributionGroup',
        owner_id: group._id,
        participant_type: 'ContributionGroupMember',
        participant_id: membership._id,
        expected_amount: amount,
        currency: 'KES',
        due_date: group.contribution_end_date || new Date(Date.now() + 30 * 86400000),
        period_start: group.start_date || new Date(),
        period_end: group.contribution_end_date || new Date(Date.now() + 30 * 86400000),
        status: 'pending'
      });
      pledge = await ContributionPledge.create({
        contribution_group_id: group._id,
        member_id: membership._id,
        plan_id: plan._id,
        obligation_id: obligation._id,
        pledged_amount: amount,
        currency: 'KES'
      });
    } else {
      pledge = existingPledge;
    }
  }

  return { group, membership, pledge };
};
