import membersApi from "../api/members.api";

// Normalizes the two backends' differently-shaped responses into one
// consistent shape so hooks/components never branch on type themselves.
const membersService = {
  async list(type, workspaceId) {
    const { data } = await membersApi.list(type, workspaceId);
    return data.data.members || [];
  },

  async overview(type, workspaceId) {
    const { data } = await membersApi.overview(type, workspaceId);
    return data.data;
  },

  async contributionMatrix(workspaceId, month) {
    const { data } = await membersApi.contributionMatrix(workspaceId, month);
    return data.data;
  },

  async add(type, workspaceId, payload) {
    // Accepts either an object ({ phone, name } or { userId }) or a legacy string userId
    const requestPayload = typeof payload === "string" ? { userId: payload } : payload;
    const { data } = await membersApi.add(type, workspaceId, requestPayload);
    
    // Chama wraps the created membership as { member }, Contribution
    // Group as { membership } — same document, different key.
    return data.data.member || data.data.membership;
  },

  async updateRole(type, workspaceId, memberId, role) {
    const { data } = await membersApi.updateRole(type, workspaceId, memberId, role);
    return data.data.member || data.data.membership;
  },

  async assessExit(type, workspaceId, memberId) {
    const { data } = await membersApi.assessExit(type, workspaceId, memberId);
    return data.data;
  },

  async remove(type, workspaceId, memberId) {
    const { data } = await membersApi.remove(type, workspaceId, memberId);
    if (data.data?.exitRequest) return data.data;
    return data.data.member || data.data.membership;
  },

  async updateProfile(type, workspaceId, memberId, payload) {
    const { data } = await membersApi.updateProfile(
      type,
      workspaceId,
      memberId,
      payload
    );
    return data.data.member || data.data.membership;
  },

  // Bulk onboarding: payload is { csv } or { members: [{name, phone}] }.
  // Returns the backend's per-row report unchanged.
  async bulkImport(type, workspaceId, payload) {
    const { data } = await membersApi.bulkImport(type, workspaceId, payload);
    return data.data;
  },

  async updateStatus(type, workspaceId, memberId, status) {
    const { data } = await membersApi.updateStatus(type, workspaceId, memberId, status);
    return data.data.member || data.data.membership;
  },

  async transferTreasurer(type, workspaceId, newTreasurerMemberId) {
    const { data } = await membersApi.transferTreasurer(type, workspaceId, newTreasurerMemberId);
    return data.data;
  },

  async reorderPayoutPositions(type, workspaceId, order) {
    const { data } = await membersApi.reorderPayoutPositions(type, workspaceId, order);
    return data.data.members || [];
  },
};

export default membersService;
