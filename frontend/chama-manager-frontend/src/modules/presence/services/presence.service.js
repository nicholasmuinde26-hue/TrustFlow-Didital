import presenceApi from "../api/presence.api";

const presenceService = {
  async list(workspaceId) {
    const { data } = await presenceApi.list(workspaceId);
    // api.get resolves to the axios response; its .data is the envelope
    // { success, data: { presence } } — unwrap both levels.
    return data?.data?.presence || data?.presence || [];
  },

  async ping(workspaceId) {
    await presenceApi.ping(workspaceId);
  },
};

export default presenceService;