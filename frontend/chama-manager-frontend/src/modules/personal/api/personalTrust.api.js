import api from "@/app/services/api";

// Personal trust score — the solo-user credit signal built from Personal
// Space data. Authed endpoints manage the snapshot + share link; the
// public one is what a lender/chama sees (token in the URL is the only
// credential, same pattern as the public IOU page).
export const personalTrustApi = {
  get() {
    return api.get("/personal/trust-score");
  },
  recompute() {
    return api.post("/personal/trust-score/recompute");
  },
  share() {
    return api.post("/personal/trust-score/share");
  },
  revoke() {
    return api.delete("/personal/trust-score/share");
  },
};

export const publicPersonalTrustApi = {
  getByToken(token) {
    return api.get(`/public/personal-trust/${token}`);
  },
};
