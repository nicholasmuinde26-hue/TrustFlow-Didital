import api from "@/app/services/api";

// Chama and Contribution Group members are genuinely different resources
// on the backend (different routes, different response shapes, different
// role vocabularies) — this dispatches by workspace type so the rest of
// the frontend (hooks/components/page) can stay uniform.
//
// Burial Chamas are Chama documents underneath (same ChamaMembership
// model, same routes), so they're treated identically to "chama" here.
const isChamaType = (type) => type === "chama" || type === "burial-chama";

const membersApi = {
  list(type, workspaceId) {
    if (isChamaType(type)) {
      return api.get(`/chamas/${workspaceId}/members`);
    }

    return api.get(`/contribution-groups/${workspaceId}/members`);
  },

  overview(type, workspaceId) {
    if (isChamaType(type)) return api.get(`/chamas/${workspaceId}/members-overview`);
    throw new Error("Members overview is only available for Chamas");
  },

  contributionMatrix(workspaceId, month) {
    return api.get(`/workspaces/${workspaceId}/finance/contribution-matrix`, { params: { month } });
  },

  // Adds a member directly using their raw database user id. Both
  // backends require this exact field — there is no phone/email lookup
  // endpoint (see CHANGES doc), so the caller must already know it.
  add(type, workspaceId, payload) {
    if (isChamaType(type)) {
      return api.post(`/chamas/${workspaceId}/members`, payload);
    }

    return api.post(`/contribution-groups/${workspaceId}/members`, payload);
  },

  updateRole(type, workspaceId, memberId, role) {
    if (isChamaType(type)) {
      return api.patch(`/chamas/${workspaceId}/members/${memberId}/role`, { role });
    }

    return api.patch(
      `/contribution-groups/${workspaceId}/members/${memberId}/role`,
      { role }
    );
  },

  // Chama soft-removes via PATCH .../remove; Contribution Group actually
  // uses DELETE. This is the backend's own inconsistency, not a typo.
  remove(type, workspaceId, memberId) {
    if (isChamaType(type)) {
      return api.post(`/chamas/${workspaceId}/members/${memberId}/exit`, {});
    }

    return api.delete(`/contribution-groups/${workspaceId}/members/${memberId}`);
  },

  updateProfile(type, workspaceId, memberId, payload) {
    if (isChamaType(type)) {
      return api.patch(
        `/chamas/${workspaceId}/members/${memberId}/profile`,
        payload
      );
    }

    throw new Error("Member profile updates are only supported for Chamas");
  },

  // Chama-only: Chama also supports suspending/reactivating a member and
  // transferring the Treasurer role. Contribution Groups have no
  // equivalent backend routes for either.
  assessExit(type, workspaceId, memberId) {
    if (isChamaType(type)) return api.get(`/chamas/${workspaceId}/members/${memberId}/exit-assessment`);
    throw new Error("Exit assessment is only supported for Chamas");
  },

  disburseExit(type, workspaceId, exitRequestId, payload) {
    if (isChamaType(type)) return api.post(`/chamas/${workspaceId}/member-exits/${exitRequestId}/disburse`, payload);
    throw new Error("Member exit disbursement is only supported for Chamas");
  },

  requestOwnExit(type, workspaceId, memberId, reason = "") {
    if (isChamaType(type)) return api.post(`/chamas/${workspaceId}/members/${memberId}/exit`, { reason });
    throw new Error("Member exit is only supported for Chamas");
  },

  myExitRequests(type, workspaceId) {
    if (isChamaType(type)) return api.get(`/chamas/${workspaceId}/member-exits/mine`);
    throw new Error("Member exit is only supported for Chamas");
  },

  exitQueue(type, workspaceId, scope = "open") {
    if (isChamaType(type)) return api.get(`/chamas/${workspaceId}/member-exits`, { params: { scope } });
    throw new Error("Member exit is only supported for Chamas");
  },

  decideExit(type, workspaceId, exitRequestId, decision, comment = "") {
    if (isChamaType(type)) return api.post(`/chamas/${workspaceId}/member-exits/${exitRequestId}/decision`, { decision, comment });
    throw new Error("Member exit is only supported for Chamas");
  },

  cancelExit(type, workspaceId, exitRequestId) {
    if (isChamaType(type)) return api.post(`/chamas/${workspaceId}/member-exits/${exitRequestId}/cancel`);
    throw new Error("Member exit is only supported for Chamas");
  },

  // Chama-only: bulk onboarding from a CSV file (or a rows array).
  // Returns { total, added, failed, results[] } with a per-row outcome
  // so the treasurer can fix and re-import only the failures.
  bulkImport(type, workspaceId, payload) {
    if (isChamaType(type)) {
      return api.post(`/chamas/${workspaceId}/members/bulk-import`, payload);
    }

    throw new Error("Bulk member import is only supported for Chamas");
  },

  updateStatus(type, workspaceId, memberId, status) {
    if (isChamaType(type)) {
      return api.patch(`/chamas/${workspaceId}/members/${memberId}/status`, { status });
    }

    throw new Error("Member status updates are only supported for Chamas");
  },

  transferTreasurer(type, workspaceId, newTreasurerMemberId) {
    if (isChamaType(type)) {
      return api.patch(`/chamas/${workspaceId}/members/transfer-treasurer`, {
        newTreasurerMemberId,
      });
    }

    throw new Error("Treasurer transfer is only supported for Chamas");
  },

  // Chama-only: arranges the Merry-Go-Round rotation — who receives the
  // payout, and in what order. `order` is the full list of active
  // ChamaMembership IDs, first payout to last. No Contribution Group
  // equivalent exists on the backend.
  reorderPayoutPositions(type, workspaceId, order) {
    if (isChamaType(type)) {
      return api.patch(`/chamas/${workspaceId}/members/payout-order`, {
        order,
      });
    }

    throw new Error("Payout order is only supported for Chamas");
  },

  // Verification vouching (L2) — Chama-only. `memberId` is the
  // ChamaMembership id, same as every other member route here.
  attest(type, workspaceId, memberId, note = "") {
    if (isChamaType(type)) {
      return api.post(`/chamas/${workspaceId}/members/${memberId}/attest`, { note });
    }
    throw new Error("Vouching is only supported for Chamas");
  },

  listAttestations(type, workspaceId, memberId) {
    if (isChamaType(type)) {
      return api.get(`/chamas/${workspaceId}/members/${memberId}/attestations`);
    }
    throw new Error("Vouching is only supported for Chamas");
  },

  revokeAttestation(type, workspaceId, attestationId) {
    if (isChamaType(type)) {
      return api.post(`/chamas/${workspaceId}/attestations/${attestationId}/revoke`, {});
    }
    throw new Error("Vouching is only supported for Chamas");
  },
};

export default membersApi;
