import api, { unwrap } from '../../api/client';

export type MgrRound = {
  _id: string;
  round_number: number;
  status: string;
  due_date?: string;
  round_start?: string;
  round_end?: string;
  expected_amount?: number;
  collected_amount?: number;
  recipient_id?: {
    _id?: string;
    user_id?: { name?: string; email?: string; phone?: string };
  } | string;
};

export type MgrObligation = {
  _id: string;
  participant_id?: { _id?: string; user_id?: { name?: string } } | string;
  expected_amount?: number;
  paid_amount?: number;
  due_date?: string;
  status?: string;
};

export type MgrOverview = {
  hasPolicy: boolean;
  policy?: {
    _id?: string;
    name?: string;
    status?: string;
    frequency?: string;
    description?: string;
    start_date?: string;
    contribution_deadline_day?: number;
    grace_period_days?: number;
    uniform_amount?: number;
    contribution_rule?: {
      type?: string;
      uniform_amount?: number;
      member_amounts?: { member_id?: any; amount?: number }[];
    };
    rotation_rule?: { order_type?: string };
    payout_rule?: {
      calculation?: string;
      allow_payout_before_100_pct?: boolean;
      min_collection_threshold_pct?: number;
      unpaid_handling?: string;
    };
    eligibility_rule?: {
      require_active_membership?: boolean;
      require_full_contributions?: boolean;
      check_overdue_loans?: boolean;
      check_outstanding_penalties?: boolean;
      check_minimum_savings?: boolean;
    };
    penalty_rule?: {
      penalty_type?: string;
      penalty_amount?: number;
      grace_days?: number;
      default_action?: string;
    };
    approval_rule?: {
      required_approvals?: number;
      eligible_roles?: string[];
      allow_initiator_approval?: boolean;
    };
    participants?: any[];
    [key: string]: any;
  } | null;
  rounds?: MgrRound[];
  currentRound?: MgrRound | null;
  obligations?: MgrObligation[];
};

export type MgrMember = {
  _id: string;
  user_id?: { name?: string; phone?: string; email?: string } | string;
  role?: string;
  status?: string;
};

export const mgrApi = {
  getOverview: async (chamaId: string) => {
    return unwrap<MgrOverview>(await api.get(`/mgr/overview/${chamaId}`));
  },

  getMembers: async (chamaId: string) => {
    const data: any = unwrap(await api.get(`/mgr/members/${chamaId}`));
    return (Array.isArray(data) ? data : data?.members || []) as MgrMember[];
  },

  // Treasurer-only: confirm a member's rotation position for the round.
  confirmPosition: async (roundId: string) => {
    return unwrap<any>(await api.post(`/mgr/rounds/${roundId}/confirm-position`));
  },

  // Recipient marks their payout as received.
  markReceived: async (roundId: string) => {
    return unwrap<any>(await api.post(`/mgr/rounds/${roundId}/received`));
  },

  // Treasurer-only: nudge members who haven't paid this round.
  // channels: subset of 'app' | 'sms' | 'whatsapp'; participantId narrows to one member.
  sendReminders: async (roundId: string, payload?: { channels?: string[]; participantId?: string }) => {
    return unwrap<any>(await api.post(`/mgr/rounds/${roundId}/send-reminders`, payload || {}));
  },

  // Treasurer-only: record an offline/cash contribution for a member.
  recordPayment: async (chamaId: string, payload: { memberId: string; amount: number; paymentMethod?: string; phoneNumber?: string; reference?: string }) => {
    return unwrap<any>(await api.post(`/mgr/payment/${chamaId}`, payload));
  },

  // Treasurer-only: propose the round payout for approval.
  proposePayout: async (roundId: string, payload: { amount?: number; disbursementMethod?: string; phoneNumber?: string; notes?: string }) => {
    return unwrap<any>(await api.post(`/mgr/rounds/${roundId}/propose-payout`, payload));
  },

  // Treasurer-only: disburse an approved payout.
  disbursePayout: async (roundId: string, payload?: { externalReference?: string }) => {
    return unwrap<any>(await api.post(`/mgr/rounds/${roundId}/disburse`, payload || {}));
  },

  // Treasurer-only: create a draft MGR policy.
  createPolicy: async (chamaId: string, policyData: any) => {
    return unwrap<any>(await api.post(`/mgr/policy/${chamaId}`, policyData));
  },

  // Treasurer-only: edit a draft policy.
  updatePolicy: async (chamaId: string, policyId: string, policyData: any) => {
    return unwrap<any>(await api.patch(`/mgr/policy/${chamaId}/${policyId}`, policyData));
  },

  // Treasurer-only: activate a draft → generates all rounds.
  activatePolicy: async (chamaId: string, policyId: string) => {
    return unwrap<any>(await api.post(`/mgr/policy/${chamaId}/${policyId}/activate`));
  },

  // Treasurer-only: re-sequence the payout rotation (audit-logged).
  reorderRotation: async (chamaId: string, policyId: string, newOrderArray: string[]) => {
    return unwrap<any>(await api.patch(`/mgr/policy/${chamaId}/${policyId}/reorder`, { newOrderArray }));
  },
};
