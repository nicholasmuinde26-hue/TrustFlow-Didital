import api, { unwrap } from '../../api/client';

export type Beneficiary = {
  _id: string;
  first_name?: string;
  last_name?: string;
  other_names?: string;
  relationship?: string;
  custom_relationship?: string;
  date_of_birth?: string;
  gender?: string;
  phone?: string;
  residence?: string;
  eligibility_status?: string;
  membership_id?: string | {
    user_id?: { first_name?: string; last_name?: string; phone_number?: string } | string;
  };
};

export type HouseholdMember = {
  membership_id?: { user_id?: { first_name?: string; last_name?: string; phone_number?: string } } | string;
  role?: string;
};

export type Household = {
  _id: string;
  household_name?: string;
  status?: string;
  primary_member_id?: { user_id?: { first_name?: string; last_name?: string } } | string;
  members?: HouseholdMember[];
  contribution_config?: { method?: string };
};

export type BurialCaseType =
  | 'member_death'
  | 'spouse_death'
  | 'child_death'
  | 'parent_death'
  | 'dependant_death';

export type CreateBurialCasePayload = {
  // Idempotency key for offline-queue replays — backend returns the
  // original case when a report with the same key already exists.
  client_report_id?: string;
  case_type: BurialCaseType;
  // Officials reporting on a member's behalf send the member's membership id.
  member?: { membership_id: string };
  deceased: {
    beneficiary_id?: string;
    first_name: string;
    last_name: string;
    relationship_to_member: string;
    date_of_death: string;
  };
  claimant: {
    name: string;
    phone: string;
    relationship: string;
  };
};

export type MyCoverage = {
  status: string;
  covered: boolean;
  covered_since?: string;
  waiting_period_ends_at?: string;
  days_remaining?: number;
  arrears_amount?: number;
  arrears_months?: number;
  lapse_reason?: string | null;
  dependants?: Beneficiary[];
  household?: { _id: string; name?: string; contribution_method?: string } | null;
};

export type LevyCollectionMember = {
  obligation_id: string;
  member_name: string;
  member_phone?: string | null;
  role?: string | null;
  expected: string;
  paid: string;
  balance: string;
  status: string;
  due_date?: string | null;
  is_self?: boolean;
};

export type LevyCollection = {
  case_id: string;
  case_number?: string;
  levy_plan_id?: string | null;
  currency: string;
  due_date?: string | null;
  totals: {
    assessed: number;
    expected: string;
    collected: string;
    outstanding: string;
    progress: number;
  };
  by_status?: Record<string, number>;
  members: LevyCollectionMember[];
  is_official?: boolean;
};

export type ArrearsAgeingMember = {
  membership_id: string;
  member_name: string;
  member_phone?: string | null;
  role?: string | null;
  outstanding: string;
  obligations: number;
  oldest_days_overdue: number;
  bucket: string;
  is_self?: boolean;
};

export type ArrearsAgeing = {
  chama_id: string;
  generated_at: string;
  buckets: Record<string, { obligations: number; amount: string }>;
  totals: { members_in_arrears: number; total_outstanding: string };
  members: ArrearsAgeingMember[];
  is_official?: boolean;
};

export type ArrearsReminderResult = {
  month: string;
  reminded: number;
  already_sent: number;
  members_in_arrears: number;
};

export type LegacyImportBatch = {
  _id: string;
  name: string;
  description?: string;
  source_type?: string;
  status: 'draft' | 'in_review' | 'completed' | 'cancelled';
  record_counts?: {
    total: number;
    pending: number;
    verified: number;
    rejected: number;
    imported: number;
  };
  created_at?: string;
};

export type LegacyImportRecord = {
  _id: string;
  batch_id: string;
  page_number?: number | null;
  image_url?: string | null;
  member_name: string;
  phone?: string;
  relationship?: string;
  custom_relationship?: string;
  notes?: string;
  raw_text?: string;
  national_id_last4?: string | null;
  status: 'pending_review' | 'verified' | 'rejected' | 'imported' | 'duplicate';
  imported_beneficiary_id?: string | null;
  imported_membership_id?: string | null;
  rejection_reason?: string;
};

export type LegacyImportBatchDetail = {
  batch: LegacyImportBatch;
  records: LegacyImportRecord[];
};

const base = '/burial-chama';

export type NextOfKinContact = {
  _id?: string;
  full_name: string;
  relationship: string;
  phone: string;
  national_id_last4?: string;
  share_percentage: number;
  is_primary?: boolean;
};

export type NextOfKinContactInput = {
  full_name: string;
  relationship: string;
  phone: string;
  national_id: string;
  share_percentage: number;
};

export const burialApi = {
  beneficiaries: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/beneficiaries`));
    const raw = res?.beneficiaries || res?.data?.beneficiaries || (Array.isArray(res) ? res : []);
    return (Array.isArray(raw) ? raw : []) as Beneficiary[];
  },

  myBeneficiaries: async (membershipId: string) => {
    const res = unwrap<any>(await api.get(`${base}/membership/${membershipId}/beneficiaries`));
    const raw = res?.data || res;
    return (Array.isArray(raw) ? raw : []) as Beneficiary[];
  },

  addBeneficiary: async (membershipId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/membership/${membershipId}/beneficiaries`, payload));
    return (res?.data || res) as Beneficiary;
  },

  verifyBeneficiary: async (beneficiaryId: string, action: 'confirm' | 'reject') => {
    const res = unwrap<any>(await api.put(`${base}/beneficiaries/${beneficiaryId}/verification`, { action }));
    return (res?.data || res) as Beneficiary;
  },

  households: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/households`));
    const raw = res?.households || res?.data?.households || (Array.isArray(res) ? res : []);
    return {
      membershipModel: res?.membership_model || res?.data?.membership_model,
      households: (Array.isArray(raw) ? raw : []) as Household[],
    };
  },

  myCoverage: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/coverage/me`));
    return (res?.coverage || res || res?.data) as MyCoverage;
  },

  nextOfKin: async (membershipId: string) => {
    const res = unwrap<any>(await api.get(`${base}/membership/${membershipId}/next-of-kin`));
    const raw = res?.data || res || [];
    return (Array.isArray(raw) ? raw : []) as NextOfKinContact[];
  },

  // Replace semantics: the full contact set is submitted at once and shares
  // must total 100%. national_id is required per contact — the API only
  // returns the last4, so edits re-collect the full ID.
  replaceNextOfKin: async (membershipId: string, contacts: NextOfKinContactInput[]) => {
    const res = unwrap<any>(await api.put(`${base}/membership/${membershipId}/next-of-kin`, { contacts }));
    return (res?.data || res) as NextOfKinContact[];
  },

  arrearsAgeing: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/arrears-ageing`));
    return (res?.data || res) as ArrearsAgeing;
  },

  sendArrearsReminders: async (workspaceId: string) => {
    const res = unwrap<any>(await api.post(`${base}/chama/${workspaceId}/arrears/reminders`));
    return (res?.data || res) as ArrearsReminderResult;
  },

  // Legacy digitization
  legacyImportBatches: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/legacy-imports`));
    return (Array.isArray(res) ? res : res?.data || []) as LegacyImportBatch[];
  },

  createLegacyImportBatch: async (workspaceId: string, payload: { name: string; description?: string; source_type?: string }) => {
    const res = unwrap<any>(await api.post(`${base}/chama/${workspaceId}/legacy-imports`, payload));
    return (res?.data || res) as LegacyImportBatch;
  },

  getLegacyImportBatch: async (batchId: string) => {
    const res = unwrap<any>(await api.get(`${base}/legacy-imports/${batchId}`));
    return (res?.data || res) as LegacyImportBatchDetail;
  },

  updateLegacyImportBatch: async (batchId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.put(`${base}/legacy-imports/${batchId}`, payload));
    return (res?.data || res) as LegacyImportBatch;
  },

  addLegacyImportRecord: async (batchId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/legacy-imports/${batchId}/records`, payload));
    return (res?.data || res) as LegacyImportRecord;
  },

  updateLegacyImportRecord: async (batchId: string, recordId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.put(`${base}/legacy-imports/${batchId}/records/${recordId}`, payload));
    return (res?.data || res) as LegacyImportRecord;
  },

  importLegacyRecord: async (batchId: string, recordId: string, membershipId: string) => {
    const res = unwrap<any>(await api.post(`${base}/legacy-imports/${batchId}/records/${recordId}/import`, { membership_id: membershipId }));
    return (res?.data || res) as any;
  },

  completeLegacyImportBatch: async (batchId: string) => {
    const res = unwrap<any>(await api.post(`${base}/legacy-imports/${batchId}/complete`));
    return (res?.data || res) as LegacyImportBatch;
  },

  listCases: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/cases`));
    if (Array.isArray(res)) return res;
    if (Array.isArray(res?.cases)) return res.cases;
    if (Array.isArray(res?.data)) return res.data;
    return [];
  },

  getCase: async (caseId: string) => {
    const res = unwrap<any>(await api.get(`${base}/cases/${caseId}`));
    return (res?.data || res) as any;
  },

  getCaseLevyCollection: async (caseId: string) => {
    const res = unwrap<any>(await api.get(`${base}/cases/${caseId}/levy-collection`));
    return (res?.data || res) as LevyCollection;
  },

  updateCaseStatus: async (caseId: string, status: string, extra: Record<string, any> = {}) => {
    const res = unwrap<any>(await api.put(`${base}/cases/${caseId}/status`, { status, ...extra }));
    return (res?.data || res) as any;
  },

  calculateBenefit: async (caseId: string, exGratia = false) => {
    const res = unwrap<any>(await api.post(`${base}/cases/${caseId}/calculate-benefit`, { ex_gratia: exGratia }));
    return (res?.data || res) as any;
  },

  submitCommitteeVote: async (caseId: string, vote: 'yes' | 'no' | 'abstain', comments?: string) => {
    const res = unwrap<any>(await api.post(`${base}/cases/${caseId}/committee-vote`, { vote, comments }));
    return (res?.data || res) as any;
  },

  recordHomeVisit: async (caseId: string, completed: boolean, notes = '') => {
    const res = unwrap<any>(await api.put(`${base}/cases/${caseId}/home-visit`, { completed, notes }));
    return (res?.data || res) as any;
  },

  resolveFraudFlag: async (caseId: string, flagId: string, reason: string) => {
    const res = unwrap<any>(await api.put(`${base}/cases/${caseId}/fraud-flags/${flagId}/resolve`, { reason }));
    return (res?.data || res) as any;
  },

  requestPayoutApproval: async (caseId: string) => {
    const res = unwrap<any>(await api.post(`${base}/cases/${caseId}/payout/approval`));
    return (res?.data || res?.approval || res) as any;
  },

  disburseBenefit: async (caseId: string) => {
    const res = unwrap<any>(await api.post(`${base}/cases/${caseId}/payout/disburse`));
    return (res?.data || res) as any;
  },

  // Equipment hire
  listEquipment: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/equipment`));
    return (Array.isArray(res) ? res : res?.data || []) as any[];
  },
  listEquipmentBookings: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/equipment-bookings`));
    return (Array.isArray(res) ? res : res?.data || []) as any[];
  },
  createEquipment: async (workspaceId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/chama/${workspaceId}/equipment`, payload));
    return (res?.data || res) as any;
  },
  createEquipmentBooking: async (workspaceId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/chama/${workspaceId}/equipment-bookings`, payload));
    return (res?.data || res) as any;
  },
  returnEquipment: async (bookingId: string, notes?: string) => {
    const res = unwrap<any>(await api.post(`${base}/equipment-bookings/${bookingId}/return`, { notes }));
    return (res?.data || res) as any;
  },

  // Command centre — aggregated officials dashboard (one call)
  commandCentre: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/command-centre`));
    return (res?.data || res) as any;
  },

  // Fundraising (harambee)
  listCampaigns: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${workspaceId}/fundraising-campaigns`));
    return (Array.isArray(res) ? res : res?.data || []) as any[];
  },
  createCampaign: async (workspaceId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/chama/${workspaceId}/fundraising-campaigns`, payload));
    return (res?.data || res) as any;
  },
  recordCampaignContribution: async (workspaceId: string, campaignId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/fundraising-campaigns/${campaignId}/contributions`, payload));
    return (res?.data || res) as any;
  },

  addCaseDocuments: async (
    caseId: string,
    documents: { document_type: string; document_url: string; document_number?: string; notes?: string }[]
  ) => {
    const res = unwrap<any>(await api.post(`${base}/cases/${caseId}/documents`, { documents }));
    return (res?.data || res) as any;
  },

  verifyDocument: async (caseId: string, documentId: string, verified: boolean) => {
    const res = unwrap<any>(await api.put(`${base}/cases/${caseId}/documents/${documentId}/verify`, { verified }));
    return (res?.data || res) as any;
  },

  createCase: async (workspaceId: string, payload: CreateBurialCasePayload) => {
    const res = unwrap<any>(
      await api.post(`${base}/cases`, {
        ...payload,
        chamaId: workspaceId,
        burial_chama_profile_id: workspaceId,
      })
    );
    return (res?.data || res?.case || res) as any;
  },
};
