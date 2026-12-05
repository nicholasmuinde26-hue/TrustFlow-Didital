// Facade: the implementation is split across focused modules.
// Public API is unchanged — all exports are re-exported here.

export { createContributionGroup } from './contributionGroup.create.js';

export {
  inviteUserToContributionGroup,
  getMyContributionGroupInvitations,
  acceptContributionGroupInvitation,
  declineContributionGroupInvitation,
} from './contributionGroup.invitations.js';

export {
  getContributionGroupById,
  getMyContributionGroups,
  getPublicGroupPreviewByJoinCode,
} from './contributionGroup.queries.js';

export {
  updateContributionGroup,
  updateContributionGroupStatus,
} from './contributionGroup.lifecycle.js';

export { joinGroupViaJoinCode } from './contributionGroup.join.js';
