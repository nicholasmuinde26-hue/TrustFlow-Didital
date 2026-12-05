import {
  attestMember,
  revokeAttestation,
  listMemberVouches,
} from './vouch.service.js';

// ========================================
// POST /api/v1/chamas/:chamaId/members/:memberId/attest
// ========================================
// Vouch for a member — counts toward their L2 "vouched" level in THIS
// workspace. Attester must be an active member with a bound device.

export const attestMemberController = async (req, res, next) => {
  try {
    const result = await attestMember({
      chamaId: req.params.chamaId,
      memberId: req.params.memberId,
      attesterUserId: req.user._id,
      note: req.body?.note || '',
    });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// ========================================
// POST /api/v1/chamas/:chamaId/attestations/:attestationId/revoke
// ========================================
// Revoke a vouch — allowed for the original attester or a workspace
// official (chairperson/treasurer/secretary/auditor/committee_member).

export const revokeAttestationController = async (req, res, next) => {
  try {
    const result = await revokeAttestation({
      chamaId: req.params.chamaId,
      attestationId: req.params.attestationId,
      actorUserId: req.user._id,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// ========================================
// GET /api/v1/chamas/:chamaId/members/:memberId/attestations
// ========================================
// Transparency: who has vouched for this member (live and revoked).

export const listMemberVouchesController = async (req, res, next) => {
  try {
    const attestations = await listMemberVouches({
      chamaId: req.params.chamaId,
      memberId: req.params.memberId,
    });
    res.json({ success: true, data: attestations });
  } catch (error) {
    next(error);
  }
};
