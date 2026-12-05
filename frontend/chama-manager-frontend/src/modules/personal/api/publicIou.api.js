import api from "@/app/services/api";

// Public IOU link — no auth. Served from /api/v1/public/iou; the share
// token in the URL is the only credential.
export const publicIouApi = {
  getByToken(token) {
    return api.get(`/public/iou/${token}`);
  },
  acknowledge(token) {
    return api.post(`/public/iou/${token}/acknowledge`);
  },
  dispute(token, reason) {
    return api.post(`/public/iou/${token}/dispute`, { reason });
  },
};
