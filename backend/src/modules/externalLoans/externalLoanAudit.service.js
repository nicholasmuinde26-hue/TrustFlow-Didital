import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';

export async function recordExternalLoanAudit({ userId, chamaId, action, resourceType, resourceId, before = null, after = null, session = null, isSystemGenerated = false }) {
  try {
    return await createAuditLog({
      actorUserId: isSystemGenerated ? null : userId,
      isSystemGenerated,
      scopeType: AUDIT_SCOPE_TYPES.CHAMA,
      chamaId,
      action,
      resourceType,
      resourceId,
      before,
      after,
      session,
    });
  } catch (error) {
    console.error(`[external-loans] audit write failed for ${action}:`, error.message);
    return null;
  }
}
