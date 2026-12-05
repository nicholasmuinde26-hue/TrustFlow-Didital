import ApprovalRequest from '../../models/ApprovalRequest.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import Committee from '../../models/Committee.js';
import permissionService from '../../services/permission.service.js';
import MemberExitRequest from '../../models/MemberExitRequest.js';
import AssetTransaction from '../../models/AssetTransaction.js';
import BurialCase from '../../models/BurialCase.js';
import { notifyWorkspace } from '../../services/workspaceNotify.js';

class ApprovalService {
  /**
   * Create a new approval request with enhanced permission context
   */
  async createRequest({
    chamaId,
    resourceType,
    resourceId,
    action = 'DISBURSE',
    title,
    description = '',
    amount = null,
    initiatedByMembershipId,
    requiredApprovals = 2,
    eligibleRoles = ['chairperson', 'secretary', 'treasurer'],
    allowInitiatorApproval = false,
    permissionKey = null,
    requiredCommittee = null,
    workflowStages = [],
    expiresAt = null,
    metadata = {}
  }) {
    const request = await ApprovalRequest.create({
      chama_id: chamaId,
      resource_type: resourceType,
      resource_id: resourceId,
      action,
      title,
      description,
      amount,
      initiated_by: initiatedByMembershipId,
      required_approvals: requiredApprovals,
      eligible_roles: eligibleRoles,
      allow_initiator_approval: allowInitiatorApproval,
      permission_key: permissionKey,
      committee_context: {
        required_committee: requiredCommittee,
        committee_approvals: requiredCommittee ? await this.setupCommitteeApprovals(chamaId, requiredCommittee) : []
      },
      workflow_stages: workflowStages,
      current_stage: workflowStages.length > 0 ? 0 : 0,
      expires_at: expiresAt,
      metadata,
      status: 'pending',
    });

    // Perform self-action checks
    await this.performSelfActionChecks(request, initiatedByMembershipId);

    // Detect conflicts of interest
    await this.detectConflicts(request, chamaId, initiatedByMembershipId);

    return request;
  }

  /**
   * Setup committee approval configuration
   */
  async setupCommitteeApprovals(chamaId, committeeType) {
    try {
      const committee = await Committee.getCommitteeByType(chamaId, committeeType);
      if (!committee) {
        return [];
      }

      return [{
        committee_id: committee._id,
        committee_type: committeeType,
        required_votes: Math.ceil(committee.members.length * committee.settings.decision_threshold),
        current_votes: 0,
        status: 'pending'
      }];
    } catch (error) {
      console.error('Setup committee approvals error:', error);
      return [];
    }
  }

  /**
   * Perform self-action prevention checks
   */
  async performSelfActionChecks(request, initiatorId) {
    const initiator = await ChamaMembership.findById(initiatorId);
    if (!initiator) return;

    // Check if this is a self-initiated action that should be blocked
    const selfActionCheckTypes = [
      {
        type: 'initiator_approval',
        shouldBlock: !request.allow_initiator_approval
      },
      {
        type: 'financial_benefit',
        shouldBlock: ['LOAN_DISBURSEMENT', 'MGR_PAYOUT', 'WITHDRAWAL', 'CHAMA_CONTRIBUTION_PAYOUT'].includes(request.resource_type)
      }
    ];

    for (const checkType of selfActionCheckTypes) {
      if (checkType.shouldBlock) {
        await request.addSelfActionCheck({
          check_type: checkType.type,
          membership_id: initiatorId,
          role: initiator.role,
          blocked: true,
          reason: `Self-action prevention: ${checkType.type}`
        });
      }
    }
  }

  /**
   * Detect conflicts of interest
   */
  async detectConflicts(request, chamaId, initiatorId) {
    const initiator = await ChamaMembership.findById(initiatorId);
    if (!initiator) return;

    // Check for self-initiated financial benefit
    if (['LOAN_DISBURSEMENT', 'MGR_PAYOUT', 'WITHDRAWAL', 'CHAMA_CONTRIBUTION_PAYOUT'].includes(request.resource_type)) {
      await request.addConflict({
        membership_id: initiatorId,
        role: initiator.role,
        conflict_type: 'self_initiated',
        resolution: 'pending'
      });
    }

    // Check for committee membership conflicts
    if (request.committee_context.required_committee) {
      const committee = await Committee.getCommitteeByType(chamaId, request.committee_context.required_committee);
      if (committee && committee.isMember(initiatorId)) {
        await request.addConflict({
          membership_id: initiatorId,
          role: initiator.role,
          conflict_type: 'financial_interest',
          resolution: 'pending'
        });
      }
    }
  }

  /**
   * Submit sign-off (approve or reject) for an approval request with enhanced checks
   */
  async submitSignoff({ requestId, approverMembershipId, status, comment = '', ipAddress, userAgent }) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) throw new Error('Approval request not found');
    if (request.status !== 'pending') throw new Error(`Request is already ${request.status}`);

    // Check expiration
    if (request.isExpired()) {
      throw new Error('This approval request has expired');
    }

    const membership = await ChamaMembership.findById(approverMembershipId);
    if (!membership) throw new Error('Approver membership not found');
    if (String(membership.chama_id) !== String(request.chama_id) || membership.status !== 'active') throw new Error('Approver must be an active member of this chama');

    if (request.resource_type === 'BURIAL_BENEFIT') {
      if (!['chairperson', 'secretary'].includes(membership.role)) throw new Error('Burial benefit payouts require chairperson and secretary approvals');
      const claim = await BurialCase.findOne({ _id: request.resource_id, chama_id: request.chama_id }).select('member claimant');
      if (!claim) throw new Error('Burial claim not found');
      if (String(membership.user_id) === String(claim.member.user_id)) throw new Error('A claimant cannot approve their own family benefit');
    }

    // Check if initiator is trying to approve their own request
    if (
      !request.allow_initiator_approval &&
      String(request.initiated_by) === String(approverMembershipId)
    ) {
      await request.logPermissionCheck({
        check_type: 'self_action_prevention',
        membership_id: approverMembershipId,
        role: membership.role,
        permission_key: request.permission_key,
        result: 'self_action_blocked',
        reason: 'Initiator cannot approve their own request'
      });

      throw new Error('Initiator is not permitted to approve their own request under Chama separation-of-duties policy.');
    }

    // Check if role is eligible
    const userRole = membership.role?.toLowerCase();
    if (!request.eligible_roles.map((r) => r.toLowerCase()).includes(userRole)) {
      await request.logPermissionCheck({
        check_type: 'role_eligibility',
        membership_id: approverMembershipId,
        role: membership.role,
        permission_key: request.permission_key,
        result: 'denied',
        reason: `Role '${membership.role}' is not eligible to sign off on this request`
      });

      throw new Error(`Role '${membership.role}' is not eligible to sign off on this request.`);
    }

    // Check for conflicts of interest
    if (request.conflict_management.has_conflicts) {
      const conflict = request.conflict_management.detected_conflicts.find(
        c => String(c.membership_id) === String(approverMembershipId)
      );

      if (conflict && conflict.resolution !== 'waived') {
        await request.logPermissionCheck({
          check_type: 'conflict_of_interest',
          membership_id: approverMembershipId,
          role: membership.role,
          permission_key: request.permission_key,
          result: 'denied',
          reason: 'Conflict of interest detected'
        });

        throw new Error('Cannot approve due to conflict of interest');
      }
    }

    // Check committee requirement
    if (request.committee_context.required_committee) {
      const committee = await Committee.getCommitteeByType(request.chama_id, request.committee_context.required_committee);
      if (committee && !committee.isMember(approverMembershipId) && membership.role !== 'chairperson') {
        await request.logPermissionCheck({
          check_type: 'committee_membership',
          membership_id: approverMembershipId,
          role: membership.role,
          permission_key: request.permission_key,
          result: 'denied',
          reason: `Must be a member of ${request.committee_context.required_committee} committee`
        });

        throw new Error(`Must be a member of ${request.committee_context.required_committee} committee to approve`);
      }
    }

    // Check if already signed off by this member
    const existingIndex = request.approvals.findIndex(
      (a) => String(a.approver_id) === String(approverMembershipId)
    );

    if (existingIndex >= 0) {
      request.approvals[existingIndex].status = status;
      request.approvals[existingIndex].comment = comment;
      request.approvals[existingIndex].timestamp = new Date();
    } else {
      request.approvals.push({
        approver_id: approverMembershipId,
        role: membership.role,
        status,
        comment,
        timestamp: new Date(),
      });
    }

    // Log the permission check
    await request.logPermissionCheck({
      check_type: 'approval',
      membership_id: approverMembershipId,
      role: membership.role,
      permission_key: request.permission_key,
      result: status === 'approved' ? 'granted' : 'denied',
      reason: comment
    });

    // Evaluate overall status
    if (status === 'rejected') {
      request.status = 'rejected';
      request.resolved_at = new Date();
    } else {
      const validApprovedCount = request.approvals.filter((a) => a.status === 'approved').length;
      if (validApprovedCount >= request.required_approvals) {
        request.status = 'approved';
        request.resolved_at = new Date();
      }
    }

    await request.save();

    if (request.resource_type === 'BURIAL_BENEFIT' && ['approved', 'rejected'].includes(request.status)) {
      await BurialCase.updateOne(
        { _id: request.resource_id, chama_id: request.chama_id, 'payout.approval_request_id': request._id },
        { $set: { 'payout.status': request.status === 'approved' ? 'ready' : 'failed' } }
      );
    }

    // Keep a member-raised asset discrepancy flag in step with its approval
    // request no matter which surface leadership signs off from (the asset
    // page's review queue, or the generic approvals endpoint).
    if (request.resource_type === 'ASSET_DISCREPANCY' && ['approved', 'rejected'].includes(request.status)) {
      await AssetTransaction.findOneAndUpdate(
        { _id: request.resource_id, flag_request_id: request._id, flag_status: 'flagged' },
        { $set: { flag_status: request.status === 'approved' ? 'confirmed' : 'dismissed' } }
      );
    }

    // Workspace feature switches: apply (or cancel, if open data appeared while
    // waiting) once the request reaches a final decision, and audit it.
    if (request.resource_type === 'WORKSPACE_MODULES' && ['approved', 'rejected'].includes(request.status)) {
      const { handleModuleChangeDecision } = await import('../workspaces/index.js');
      await handleModuleChangeDecision(request, { approverMembershipId });
    }

    if (request.resource_type === 'WITHDRAWAL' && request.status === 'approved') {
      await MemberExitRequest.findOneAndUpdate(
        { _id: request.resource_id, approval_request_id: request._id, status: 'pending_approval' },
        { $set: { status: 'approved', approved_at: new Date() } }
      );
    }

    if (request.resource_type === 'WITHDRAWAL' && request.status === 'rejected') {
      await MemberExitRequest.findOneAndUpdate(
        { _id: request.resource_id, approval_request_id: request._id, status: 'pending_approval' },
        { $set: { status: 'rejected' } }
      );
    }

    // Loan disbursement: the ApprovalRequest IS the maker-checker gate —
    // once the quorum signs off, the actual money movement runs.
    if (request.resource_type === 'LOAN_DISBURSEMENT' && ['approved', 'rejected', 'cancelled'].includes(request.status)) {
      const { handleDisbursementDecision } = await import('../loans/index.js');
      await handleDisbursementDecision(request).catch((err) =>
        console.error('[approval] LOAN_DISBURSEMENT decision failed:', err.message)
      );
    }

    // Contribution rule changes: apply the stored patch (or mark it
    // rejected) once the request reaches a final decision.
    if (request.resource_type === 'CONTRIBUTION_PLAN_CHANGE' && ['approved', 'rejected'].includes(request.status)) {
      const { handlePlanChangeDecision } = await import('../contributionPlan/index.js');
      await handlePlanChangeDecision(request).catch((err) =>
        console.error('[approval] CONTRIBUTION_PLAN_CHANGE decision failed:', err.message)
      );
    }

    // Whoever asked for the approval hears the outcome the moment it is final.
    if (['approved', 'rejected'].includes(request.status) && request.initiated_by) {
      notifyWorkspace('Chama', request.chama_id, 'APPROVAL_DECIDED', {
        message: `Your request "${request.title || request.action}" was ${request.status}.`,
        recipientMembershipIds: [request.initiated_by],
        entityType: 'ApprovalRequest',
        entityId: request._id
      });
    }

    return request;
  }

  /**
   * Get approval request by ID
   */
  async getRequestById(requestId) {
    return ApprovalRequest.findById(requestId)
      .populate('initiated_by')
      .populate('approvals.approver_id');
  }

  /**
   * Get approval requests for a Chama
   */
  async getChamaRequests(chamaId, status = null) {
    const query = { chama_id: chamaId };
    if (status) query.status = status;

    return ApprovalRequest.find(query)
      .populate('initiated_by')
      .populate('approvals.approver_id')
      .sort({ createdAt: -1 });
  }

  /**
   * Get pending approvals for a specific membership
   */
  async getPendingApprovalsForMembership(membershipId) {
    const membership = await ChamaMembership.findById(membershipId);
    if (!membership) {
      throw new Error('Membership not found');
    }

    const query = {
      status: 'pending',
      eligible_roles: membership.role
    };

    // Exclude requests already approved by this member
    const requests = await ApprovalRequest.find(query)
      .populate('initiated_by')
      .populate('approvals.approver_id')
      .sort({ createdAt: -1 });

    // Filter out requests where this member has already approved
    return requests.filter(request =>
      !request.approvals.some(approval =>
        String(approval.approver_id) === String(membershipId)
      )
    );
  }

  /**
   * Resolve conflict for a specific membership
   */
  async resolveConflict(requestId, membershipId, resolution) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    await request.resolveConflict(membershipId, resolution);
    return request;
  }

  /**
   * Escalate workflow to next stage
   */
  async escalateWorkflow(requestId, fromStage, toStage, escalatedBy, reason) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    await request.escalateWorkflow(fromStage, toStage, escalatedBy, reason);
    return request;
  }

  /**
   * Add workflow stage to approval request
   */
  async addWorkflowStage(requestId, stageData) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    await request.addWorkflowStage(stageData);
    return request;
  }

  /**
   * Process committee approval
   */
  async processCommitteeApproval(requestId, committeeId, decision, voterMembershipId) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    const committeeApproval = request.committee_context.committee_approvals.find(
      ca => String(ca.committee_id) === String(committeeId)
    );

    if (!committeeApproval) {
      throw new Error('Committee approval not found for this request');
    }

    // Update committee approval status
    if (decision === 'approved') {
      committeeApproval.current_votes++;
    } else if (decision === 'rejected') {
      committeeApproval.status = 'rejected';
    }

    // Check if committee approval is complete
    if (committeeApproval.current_votes >= committeeApproval.required_votes) {
      committeeApproval.status = 'approved';
    }

    await request.save();
    return request;
  }

  /**
   * Check and cleanup expired approval requests
   */
  async cleanupExpiredRequests() {
    return await ApprovalRequest.cleanupExpired();
  }

  /**
   * Get conflicted approval requests for a chama
   */
  async getConflictedRequests(chamaId) {
    return await ApprovalRequest.getConflictedRequests(chamaId);
  }

  /**
   * Get approval requests by permission key
   */
  async getRequestsByPermission(chamaId, permissionKey) {
    return await ApprovalRequest.getByPermissionKey(chamaId, permissionKey);
  }

  /**
   * Cancel approval request
   */
  async cancelRequest(requestId, cancelledBy, reason = '') {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    if (request.status !== 'pending') {
      throw new Error(`Cannot cancel request in ${request.status} status`);
    }

    request.status = 'cancelled';
    request.resolved_at = new Date();

    // Log the cancellation
    await request.logPermissionCheck({
      check_type: 'cancellation',
      membership_id: cancelledBy,
      role: 'unknown', // Would need to fetch membership
      permission_key: request.permission_key,
      result: 'denied',
      reason: reason || 'Request cancelled'
    });

    await request.save();
    return request;
  }

  /**
   * Add alternative approver for conflict resolution
   */
  async addAlternativeApprover(requestId, originalRole, alternativeMembershipId) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    request.conflict_management.alternative_approvers.push({
      original_role: originalRole,
      alternative_membership_id: alternativeMembershipId,
      assigned_at: new Date()
    });

    await request.save();
    return request;
  }
}

export default new ApprovalService();
