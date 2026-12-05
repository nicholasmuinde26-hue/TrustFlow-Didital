import mongoose from 'mongoose';
import { notifyWorkspace } from '../../services/workspaceNotify.js';
import notificationService from '../../services/notification.service.js';
import BurialChamaProfile from '../../models/BurialChamaProfile.js';
import BenefitPlan from '../../models/BenefitPlan.js';
import Beneficiary from '../../models/Beneficiary.js';
import BurialCase from '../../models/BurialCase.js';
import Household from '../../models/Household.js';
import PenaltyWaiver from '../../models/PenaltyWaiver.js';
import MeetingRecord from '../../models/MeetingRecord.js';
import MemberCommunicationPreferences from '../../models/MemberCommunicationPreferences.js';
import ContributionPlan from '../../models/ContributionPlan.js';
import ContributionObligation from '../../models/ContributionObligation.js';
import Fund from '../../models/Fund.js';
import Chama from '../../models/Chama.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import BurialChamaRulesEngine from './burialChamaRules.service.js';
import { ensurePlanLedgerAccount } from '../contributionPlan/index.js';
import { financeService, sendB2cPayout } from '../finance/index.js';
import { Decimal } from 'decimal.js';
import NextOfKin from '../../models/NextOfKin.js';
import ApprovalRequest from '../../models/ApprovalRequest.js';
import approvalService from '../approval/index.js';
import FinancialAccount from '../../models/FinancialAccount.js';
import FinancialTransaction from '../../models/FinancialTransaction.js';
import { accountingService } from '../finance/index.js';
import { encryptField, hashField } from '../../utils/fieldEncryption.js';
import { assertDocumentDataUri, cleanUrl } from '../../utils/imageData.js';
import BurialFundraisingCampaign from '../../models/BurialFundraisingCampaign.js';
import BurialOperationsService, { ensureBurialProfile } from './burialOperations.service.js';
import { CASE_STATUS_TRANSITIONS, OFFICIAL_ONLY_TARGETS, CASE_COMMITTEE_ROLES, CASE_OFFICIAL_ROLES } from './caseWorkflow.js';
import { isModuleEnabled } from '../../constants/workspaceModules.constants.js';

// ======================================================
// BURIAL CHAMA SERVICE
// ======================================================
// This service handles all burial chama operations
// including setup, configuration, and management.
// ======================================================

class BurialChamaService {
  static mandatoryCaseDocuments = ['death_certificate', 'burial_permit', 'deceased_id', 'relationship_proof', 'matanga_photo'];
  static async createCaseLevyObligations(burialCase, profile) {
    const model = profile.funding_rules?.funding_model || 'fixed_annual';
    const levy = new Decimal(profile.funding_rules?.per_death_levy?.toString?.() || profile.funding_rules?.per_death_levy || 0);
    if (!['per_death_levy', 'hybrid'].includes(model) || !levy.gt(0)) return { levyExpected: '0', obligationCount: 0 };

    if (burialCase.case_money?.levy_plan_id) {
      const count = await ContributionObligation.countDocuments({ case_id: burialCase._id });
      return { levyExpected: burialCase.case_money.levy_expected?.toString?.() || '0', obligationCount: count };
    }

    let memberships = await ChamaMembership.find({ chama_id: burialCase.chama_id, status: 'active' }).select('_id');
    if (['household', 'hybrid'].includes(profile.membership_model)) {
      const households = await Household.find({ chama_id: burialCase.chama_id, status: 'active' }).select('primary_member_id members.membership_id contribution_config.primary_contributor_id').lean();
      const householdMembers = new Set(households.flatMap((item) => item.members.map((member) => String(member.membership_id))));
      const householdChargers = new Set(households.map((item) => String(item.contribution_config?.primary_contributor_id || item.primary_member_id)));
      memberships = memberships.filter((membership) => !householdMembers.has(String(membership._id)) || householdChargers.has(String(membership._id)));
    }
    if (!memberships.length) return { levyExpected: '0', obligationCount: 0 };

    const amount = levy.toDecimalPlaces(2).toFixed(2);
    const now = new Date();
    const dueDate = new Date(now.getTime() + Number(profile.funding_rules?.case_levy_due_days || 14) * 86400000);
    const plan = await ContributionPlan.create({
      owner_type: 'Chama', owner_id: burialCase.chama_id, participant_type: 'ChamaMembership',
      created_by: burialCase.reported_by, name: `Case levy ${burialCase.case_number}`.slice(0, 100),
      description: `Per-death welfare levy for ${burialCase.case_number}`, contribution_type: 'fixed',
      frequency: 'once', amount: Number(amount), currency: profile.funding_rules?.currency || 'KES',
      behavior: 'welfare', start_date: now, is_permanent: false, status: 'active', activated_at: now,
    });
    const ledgerAccount = await ensurePlanLedgerAccount(plan, { actorUserId: burialCase.reported_by });
    if (!ledgerAccount) throw new Error('Could not create the case levy ledger account');
    const fund = await Fund.create({
      owner_type: 'Chama', owner_id: burialCase.chama_id, name: `Case fund ${burialCase.case_number}`.slice(0, 100),
      kind: 'case', settlement: 'retained', ledger_account_id: ledgerAccount._id, created_by: burialCase.reported_by,
    });
    plan.fund_id = fund._id;
    await plan.save();

    let existing = await ContributionObligation.countDocuments({ case_id: burialCase._id });
    if (!existing) {
      const rows = memberships.map((membership) => ({
        plan_id: plan._id, owner_type: 'Chama', owner_id: burialCase.chama_id,
        participant_type: 'ChamaMembership', participant_id: membership._id, case_id: burialCase._id,
        expected_amount: mongoose.Types.Decimal128.fromString(amount), paid_amount: mongoose.Types.Decimal128.fromString('0'),
        currency: profile.funding_rules?.currency || 'KES', due_date: dueDate, period_start: now, period_end: dueDate,
        period_key: `CASE-${burialCase._id}`, status: 'pending', notes: `Welfare levy for ${burialCase.case_number}`,
      }));
      try { await ContributionObligation.insertMany(rows, { ordered: false }); }
      catch (error) { if (error?.code !== 11000 && !error?.writeErrors?.every((item) => item.code === 11000)) throw error; }
    }
    const levyExpected = levy.times(memberships.length).toFixed(2);
    burialCase.case_money.funding_model = model;
    burialCase.case_money.levy_expected = mongoose.Types.Decimal128.fromString(levyExpected);
    burialCase.case_money.levy_plan_id = plan._id;
    await burialCase.save();
    notifyWorkspace('Chama', burialCase.chama_id, 'BURIAL_CONTRIBUTION_REQUIRED', {
      message: `A welfare levy of KES ${amount} is due from each active member for case ${burialCase.case_number} by ${dueDate.toLocaleDateString('en-KE')}.`,
      entityType: 'BurialCase', entityId: burialCase._id,
    });
    return { levyExpected, obligationCount: memberships.length };
  }

  /**
   * Auto-open a case-linked harambee campaign when a case is approved.
   * Opt-in via profile.fundraising_rules.auto_open_on_case_approval and the
   * workspace 'fundraising' module; target defaults to calculated benefit
   * minus the case levy unless fundraising_rules.default_campaign_target
   * is set. Never throws — fundraising setup must not block approval.
   */
  static async createCaseHarambee(burialCase, profile, actorId) {
    try {
      const rules = profile?.fundraising_rules || {};
      if (rules.enabled === false || !rules.auto_open_on_case_approval) return null;
      const chama = await Chama.findById(burialCase.chama_id).select('workspace_config.modules').lean();
      if (!chama || !isModuleEnabled(chama, 'fundraising')) return null;
      const existing = await BurialFundraisingCampaign.findOne({ case_id: burialCase._id, status: { $ne: 'cancelled' } }).select('_id').lean();
      if (existing) return null;

      let target = Number(rules.default_campaign_target || 0);
      if (!Number.isFinite(target) || target <= 0) {
        const benefit = Number(burialCase.benefit?.approved_amount ?? burialCase.benefit?.calculated_amount ?? 0);
        const levy = Number(burialCase.case_money?.levy_expected || 0);
        target = Math.max(0, benefit - levy);
      }
      if (target <= 0) return null;

      const deceasedName = burialCase.deceased?.full_name
        || [burialCase.deceased?.first_name, burialCase.deceased?.last_name].filter(Boolean).join(' ')
        || 'member';
      const durationDays = Number(rules.default_campaign_duration_days || 30);
      const campaign = await BurialOperationsService.createCampaign(burialCase.chama_id, actorId, {
        title: `Harambee for ${deceasedName} (${burialCase.case_number})`,
        description: `Community harambee towards the burial benefit for case ${burialCase.case_number}.`,
        target_amount: target,
        case_id: burialCase._id,
        deadline: new Date(Date.now() + durationDays * 86400000).toISOString(),
      });
      notifyWorkspace('Chama', burialCase.chama_id, 'EMERGENCY_CONTRIBUTION_OPENED', {
        message: `A harambee campaign for case ${burialCase.case_number} is now open — target KES ${target.toLocaleString('en-KE')}.`,
        entityType: 'BurialFundraisingCampaign', entityId: campaign?._id,
      });
      return campaign;
    } catch (error) {
      console.error(`[burial-harambee] auto campaign for case ${burialCase?._id} failed:`, error.message);
      return null;
    }
  }

  static redactCaseForMember(burialCase, membershipId, role) {
    const record = burialCase?.toObject ? burialCase.toObject() : { ...burialCase };
    const privileged = ['chairperson', 'treasurer', 'secretary'].includes(role);
    const ownsCase = String(record.member?.membership_id) === String(membershipId);
    if (!privileged && !ownsCase) {
      if (record.deceased) {
        delete record.deceased.national_id;
        delete record.deceased.national_id_encrypted;
        delete record.deceased.national_id_hash;
      }
      if (record.claimant) delete record.claimant.national_id;
      if (Array.isArray(record.documents)) record.documents = record.documents.map(({ document_url, document_number, ...document }) => ({ ...document, document_url: null, document_number: null }));
    }
    if (record.deceased) {
      delete record.deceased.national_id_encrypted;
      delete record.deceased.national_id_hash;
      delete record.deceased.national_id;
    }
    // Full policy snapshots contain governance thresholds; only officials see them.
    if (!privileged) delete record.policy_snapshot;
    return record;
  }

  static async listBurialCases(chamaId, membershipId, role) {
    const cases = await BurialCase.find({ chama_id: chamaId }).sort({ reported_at: -1 }).limit(200).lean();
    return cases.map((item) => this.redactCaseForMember(item, membershipId, role));
  }

  static async getBurialCase(caseId, chamaId, membershipId, role) {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId }).lean();
    if (!burialCase) throw new Error('Burial case not found');
    return this.redactCaseForMember(burialCase, membershipId, role);
  }

  /**
   * Per-member levy collection monitor for a case — the spec's "who has
   * paid / partial / outstanding" view. Officials only; plain members get
   * their own row plus aggregate totals.
   */
  static async getCaseLevyCollection(caseId, chamaId, membershipId, role) {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId }).lean();
    if (!burialCase) throw new Error('Burial case not found');

    const levyPlanId = burialCase.case_money?.levy_plan_id;
    const obligations = await ContributionObligation.find({ case_id: caseId })
      .select('participant_id expected_amount paid_amount status due_date currency')
      .lean();

    const membershipIds = [...new Set(obligations.map((o) => String(o.participant_id)))];
    const memberships = await ChamaMembership.find({ _id: { $in: membershipIds } })
      .select('_id user_id role')
      .populate('user_id', 'name phone')
      .lean();
    const memberMap = new Map(memberships.map((m) => [String(m._id), m]));

    const privileged = ['chairperson', 'treasurer', 'secretary', 'committee_member'].includes(role);

    let expected = new Decimal(0);
    let paid = new Decimal(0);
    const rows = obligations.map((o) => {
      const exp = new Decimal(o.expected_amount?.toString?.() || 0);
      const pd = new Decimal(o.paid_amount?.toString?.() || 0);
      expected = expected.plus(exp);
      paid = paid.plus(pd);
      const member = memberMap.get(String(o.participant_id));
      const isSelf = String(o.participant_id) === String(membershipId);
      return {
        obligation_id: o._id,
        member_name: member?.user_id?.name || 'Member',
        member_phone: privileged || isSelf ? member?.user_id?.phone || null : null,
        role: member?.role || null,
        expected: exp.toFixed(2),
        paid: pd.toFixed(2),
        balance: exp.minus(pd).toFixed(2),
        status: o.status,
        due_date: o.due_date,
        is_self: isSelf,
      };
    });

    const outstanding = expected.minus(paid);
    const progress = expected.gt(0) ? paid.div(expected).times(100).toDecimalPlaces(2).toNumber() : 0;
    const byStatus = rows.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {});

    rows.sort((a, b) => {
      const rank = { overdue: 0, pending: 1, partially_paid: 2, paid: 3 };
      return (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || Number(b.balance) - Number(a.balance);
    });

    return {
      case_id: caseId,
      case_number: burialCase.case_number,
      levy_plan_id: levyPlanId || null,
      currency: obligations[0]?.currency || 'KES',
      due_date: obligations[0]?.due_date || null,
      totals: {
        assessed: rows.length,
        expected: expected.toFixed(2),
        collected: paid.toFixed(2),
        outstanding: outstanding.toFixed(2),
        progress,
      },
      by_status: byStatus,
      members: privileged ? rows : rows.filter((r) => r.is_self),
      is_official: privileged,
    };
  }

  static async addCaseDocuments(caseId, chamaId, userId, documents) {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
    if (!burialCase) throw new Error('Burial case not found');
    if (!Array.isArray(documents) || documents.length < 1 || documents.length > 10) throw new Error('Provide between one and ten documents');
    const allowedTypes = ['death_certificate', 'death_notification', 'member_id', 'national_id', 'deceased_id', 'matanga_photo', 'relationship_proof', 'chiefs_letter', 'hospital_document', 'burial_permit', 'other'];
    for (const item of documents) {
      if (!allowedTypes.includes(item.document_type)) throw new Error('Unsupported document type');
      const rawUrl = String(item.document_url || '');
      let documentUrl;
      if (rawUrl.startsWith('data:')) {
        documentUrl = assertDocumentDataUri(rawUrl, { label: 'Document file' });
      } else {
        documentUrl = cleanUrl(rawUrl, 2000);
      }
      if (!documentUrl) throw new Error('Upload each evidence file before submitting it');
      burialCase.documents.push({ document_type: item.document_type, document_url: documentUrl, document_number: String(item.document_number || '').replace(/\d(?=\d{4})/g, '•').slice(0, 100), notes: String(item.notes || '').slice(0, 500), status: 'submitted', submitted_at: new Date() });
    }
    burialCase.updated_by = userId;
    await burialCase.save();
    return burialCase;
  }

  static async verifyCaseDocument(caseId, documentId, chamaId, userId, membership, verified) {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
    if (!burialCase) throw new Error('Burial case not found');
    if (membership?.role !== 'treasurer') throw new Error('Only the treasurer can verify claim evidence');
    if (String(membership._id) === String(burialCase.member.membership_id)) throw new Error('A claimant cannot verify their own family claim');
    const document = burialCase.documents.id(documentId);
    if (!document) throw new Error('Case document not found');
    document.status = verified ? 'verified' : 'rejected';
    document.verified_at = new Date();
    document.verified_by = userId;
    burialCase.updated_by = userId;
    await burialCase.save();
    return burialCase;
  }

  static async listChamaBeneficiaries(chamaId) {
    // Officials use this list to confirm member-submitted dependants, so
    // pending_verification rows are included and each carries its member.
    return Beneficiary.find({ chama_id: chamaId, eligibility_status: { $in: ['eligible', 'pending_verification'] } })
      .select('-national_id -national_id_encrypted -national_id_hash')
      .populate({ path: 'membership_id', select: 'user_id', populate: { path: 'user_id', select: 'first_name last_name phone_number' } })
      .sort({ createdAt: -1 }).limit(500).lean();
  }

  static async listHouseholds(chamaId) {
    const profile = await BurialChamaProfile.findOne({ chama_id: chamaId }).select('membership_model').lean();
    if (!profile || !['household', 'hybrid'].includes(profile.membership_model)) return { membership_model: profile?.membership_model || 'individual', households: [] };
    const households = await Household.find({ chama_id: chamaId, status: { $ne: 'dissolved' } })
      .populate({ path: 'primary_member_id', select: 'user_id', populate: { path: 'user_id', select: 'first_name last_name phone_number' } })
      .populate({ path: 'members.membership_id', select: 'user_id', populate: { path: 'user_id', select: 'first_name last_name phone_number' } })
      .sort({ createdAt: -1 }).limit(500).lean();
    return { membership_model: profile.membership_model, households };
  }

  static async getHousehold(householdId, chamaId) {
    const household = await Household.findOne({ _id: householdId, chama_id: chamaId, status: { $ne: 'dissolved' } })
      .populate({ path: 'primary_member_id', select: 'user_id', populate: { path: 'user_id', select: 'first_name last_name phone_number' } })
      .populate({ path: 'members.membership_id', select: 'user_id', populate: { path: 'user_id', select: 'first_name last_name phone_number' } }).lean();
    if (!household) throw new Error('Household not found');
    return household;
  }

  static async validateHouseholdMembers(chamaId, memberIds, householdId = null) {
    const ids = [...new Set(memberIds.map(String))];
    if (!ids.length) throw new Error('A household must have at least one member');
    const memberships = await ChamaMembership.find({ _id: { $in: ids }, chama_id: chamaId, status: 'active' }).select('_id').lean();
    if (memberships.length !== ids.length) throw new Error('Every household member must be an active member of this chama');
    const occupied = await Household.findOne({ chama_id: chamaId, status: 'active', 'members.membership_id': { $in: ids }, ...(householdId ? { _id: { $ne: householdId } } : {}) }).select('_id household_name').lean();
    if (occupied) throw new Error('A member can belong to only one active household');
  }
  static async listPenaltyWaivers(chamaId) { return PenaltyWaiver.find({ chama_id: chamaId }).sort({ createdAt: -1 }).limit(500).lean(); }
  static async listMeetingRecords(chamaId) { return MeetingRecord.find({ chama_id: chamaId }).sort({ meeting_date: -1, createdAt: -1 }).limit(500).lean(); }

  static async getMemberCoverage(membershipId, { includeDependants = true } = {}) {
    const membership = await ChamaMembership.findById(membershipId);
    if (!membership) throw new Error('Membership not found');
    const profile = await ensureBurialProfile(membership.chama_id);
    const previousStatus = membership.burial_coverage?.status || null;
    const lastNotifiedStatus = membership.burial_coverage?.status_notified || null;
    const now = new Date();
    const joinedAt = membership.joined_at ? new Date(membership.joined_at) : now;
    const waitingDays = Math.max(0, Number(profile.waiting_period_rules?.waiting_period_days || 0));
    const waitingEnds = new Date(joinedAt.getTime() + waitingDays * 86400000);
    const daysRemaining = Math.max(0, Math.ceil((waitingEnds - now) / 86400000));
    const household = await Household.findOne({ chama_id: membership.chama_id, status: 'active', 'members.membership_id': membership._id })
      .select('household_name primary_member_id contribution_config.method contribution_config.primary_contributor_id').lean();
    const sharedHouseholdMethod = household && ['single_primary', 'combined'].includes(household.contribution_config?.method);
    const arrearsMembershipId = sharedHouseholdMethod ? (household.contribution_config?.primary_contributor_id || household.primary_member_id) : membership._id;
    const arrears = await BurialChamaRulesEngine.checkArrears(arrearsMembershipId, profile);
    const suspensionMonths = Number(profile.arrears_policy?.suspension_threshold_months || 3);
    const arrearsThreshold = profile.arrears_policy?.arrears_threshold;
    const amountOverThreshold = profile.arrears_policy?.arrears_threshold_type === 'amount' && arrearsThreshold != null && new Decimal(arrears.arrears_amount).gt(arrearsThreshold.toString());
    let status = 'covered';
    let lapseReason = null;
    if (membership.status !== 'active') {
      status = 'lapsed';
      lapseReason = `Membership is ${membership.status}`;
    } else if (daysRemaining > 0 && !profile.waiting_period_rules?.partial_coverage_during_waiting) {
      status = 'waiting_period';
    } else if (profile.eligibility_rules?.good_standing_required !== false && arrears.has_arrears) {
      status = amountOverThreshold
        ? 'out_of_good_standing'
        : ((!arrearsThreshold || profile.arrears_policy?.arrears_threshold_type !== 'amount') && arrears.arrears_months >= suspensionMonths ? 'lapsed' : 'at_risk');
      if (status === 'lapsed') lapseReason = 'Contribution arrears exceed the cover suspension threshold';
      if (status === 'out_of_good_standing') lapseReason = `Contribution arrears exceed ${arrearsThreshold.toString()}`;
    }
    const coveredSince = status === 'waiting_period' ? waitingEnds : (membership.burial_coverage?.covered_since || waitingEnds);
    // Notify the member once per distinct coverage status — the daily sweep
    // and the app both land here, so transitions are caught either way.
    const shouldNotify = Boolean(previousStatus) && previousStatus !== status && lastNotifiedStatus !== status;
    membership.burial_coverage = {
      status,
      covered_since: waitingDays === 0 ? joinedAt : waitingEnds,
      waiting_period_ends_at: waitingEnds,
      last_assessed_at: now,
      lapse_reason: lapseReason,
      reinstated_at: membership.burial_coverage?.reinstated_at || null,
      status_notified: shouldNotify ? status : lastNotifiedStatus,
    };
    await membership.save();
    if (shouldNotify) {
      const arrearsText = Number(arrears.arrears_amount) > 0
        ? ` Arrears: KES ${Number(arrears.arrears_amount).toLocaleString('en-KE')}.`
        : '';
      const messages = {
        covered: 'Your burial cover is now active.',
        waiting_period: `Your burial cover starts on ${waitingEnds.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}.`,
        at_risk: `Your burial cover is at risk because of contribution arrears.${arrearsText}`,
        out_of_good_standing: `Your burial cover is out of good standing.${arrearsText}`,
        lapsed: `Your burial cover has lapsed.${arrearsText} Contact your chama officials to reinstate it.`,
      };
      notifyWorkspace('Chama', membership.chama_id, 'BURIAL_COVERAGE_CHANGED', {
        recipientMembershipIds: [membership._id],
        membershipId: membership._id,
        userId: membership.user_id,
        message: messages[status] || `Your burial cover status changed to ${status}.`,
        entityType: 'ChamaMembership',
        entityId: membership._id,
        fromStatus: previousStatus,
        toStatus: status
      });
    }
    const beneficiaries = includeDependants
      ? await Beneficiary.find({ membership_id: membershipId, eligibility_status: { $ne: 'ineligible' }, $or: [{ effective_to: null }, { effective_to: { $gt: now } }] }).select('first_name last_name relationship eligibility_status effective_from').lean()
      : [];
    return {
      status, covered: status === 'covered', covered_since: coveredSince,
      waiting_period_ends_at: waitingEnds, days_remaining: daysRemaining,
      arrears_amount: arrears.arrears_amount, arrears_months: arrears.arrears_months,
      lapse_reason: lapseReason, dependants: beneficiaries,
      household: household ? { _id: household._id, name: household.household_name, contribution_method: household.contribution_config?.method } : null,
      arrears_assessed_membership_id: arrearsMembershipId,
    };
  }

  static async getNextOfKin(membershipId, chamaId, userId, role) {
    const membership = await ChamaMembership.findOne({ _id: membershipId, chama_id: chamaId });
    if (!membership) throw new Error('Membership not found');
    const official = ['chairperson', 'treasurer', 'secretary'].includes(role);
    if (String(membership.user_id) !== String(userId) && !official) throw new Error('You may only view your own next-of-kin records');
    return NextOfKin.find({ membership_id: membershipId, chama_id: membership.chama_id, is_active: true })
      .select('-national_id_encrypted').sort({ createdAt: 1 }).lean();
  }

  static async replaceNextOfKin(membershipId, chamaId, entries, userId, role) {
    const membership = await ChamaMembership.findOne({ _id: membershipId, chama_id: chamaId });
    if (!membership) throw new Error('Membership not found');
    const official = ['chairperson', 'treasurer', 'secretary'].includes(role);
    if (String(membership.user_id) !== String(userId) && !official) throw new Error('You may only manage your own next-of-kin records');
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > 5) throw new Error('Add between one and five next-of-kin contacts');
    const totalShare = entries.reduce((sum, entry) => sum + Number(entry.share_percentage || 0), 0);
    if (entries.some((entry) => !entry.full_name || !entry.relationship || !entry.phone || !entry.national_id || Number(entry.share_percentage) <= 0)) throw new Error('Each next-of-kin contact needs a name, relationship, phone, ID and share');
    if (Math.abs(totalShare - 100) > 0.01) throw new Error('Next-of-kin shares must add up to 100%');
    const records = entries.map((entry, index) => {
      const encrypted = encryptField(String(entry.national_id).trim());
      return {
        chama_id: membership.chama_id, membership_id: membership._id,
        full_name: String(entry.full_name).trim().slice(0, 200), relationship: String(entry.relationship).trim().slice(0, 100),
        phone: String(entry.phone).trim().slice(0, 30), national_id_encrypted: encrypted.ciphertext,
        national_id_last4: encrypted.last4, share_percentage: Number(entry.share_percentage), is_primary: index === 0,
        created_by: userId
      };
    });
    await NextOfKin.updateMany({ membership_id: membership._id, chama_id: membership.chama_id, is_active: true }, { $set: { is_active: false } });
    return NextOfKin.insertMany(records);
  }

  static async recordHomeVisit(caseId, chamaId, membership, userId, completed, notes = '') {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
    if (!burialCase) throw new Error('Burial case not found');
    if (!['chairperson', 'secretary'].includes(membership?.role)) throw new Error('Only the chairperson or secretary can record a home visit');
    if (String(membership._id) === String(burialCase.member.membership_id)) throw new Error('A claimant cannot verify their own family claim');
    burialCase.home_visit = { completed: Boolean(completed), verified_by: completed ? userId : null, verified_at: completed ? new Date() : null, notes: String(notes || '').slice(0, 1000) };
    await burialCase.save();
    return burialCase;
  }

  static async resolveFraudFlag(caseId, flagId, chamaId, membership, userId, resolutionNote) {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
    if (!burialCase) throw new Error('Burial case not found');
    if (!['chairperson', 'secretary'].includes(membership?.role)) throw new Error('Only the chairperson or secretary can resolve a duplicate-claim alert');
    if (String(membership._id) === String(burialCase.member.membership_id)) throw new Error('A claimant cannot resolve their own family claim alert');
    if (!resolutionNote || String(resolutionNote).trim().length < 8) throw new Error('Record a reason for resolving this alert');
    const flag = burialCase.fraud_flags.id(flagId);
    if (!flag) throw new Error('Fraud alert not found');
    flag.resolved_at = new Date();
    flag.resolved_by = userId;
    flag.note = `${flag.note || ''} | Resolved: ${String(resolutionNote).slice(0, 350)}`.slice(0, 500);
    await burialCase.save();
    return burialCase;
  }

  static async requestBurialPayoutApproval(caseId, chamaId, membership, userId) {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
    if (!burialCase) throw new Error('Burial case not found');
    if (!['treasurer', 'chairperson'].includes(membership?.role)) throw new Error('Only the treasurer or chairperson can submit a payout for approval');
    if (burialCase.status !== 'approved') throw new Error('The case must be approved by the committee before requesting payout approval');
    if (String(membership._id) === String(burialCase.member.membership_id)) throw new Error('A member cannot initiate a payout for their own family claim');
    if (burialCase.payout?.approval_request_id) {
      const previous = await ApprovalRequest.findById(burialCase.payout.approval_request_id);
      if (previous?.status === 'pending' || previous?.status === 'approved') return previous;
    }
    const approval = await approvalService.createRequest({
      chamaId, resourceType: 'BURIAL_BENEFIT', resourceId: burialCase._id,
      action: 'BURIAL_BENEFIT_DISBURSEMENT', title: `Bereavement payout ${burialCase.case_number}`,
      description: `Approve KES ${burialCase.benefit?.approved_amount || 0} payout for ${burialCase.deceased.full_name}`,
      amount: burialCase.benefit?.approved_amount, initiatedByMembershipId: membership._id,
      requiredApprovals: 2, eligibleRoles: ['chairperson', 'secretary'], allowInitiatorApproval: false,
      permissionKey: 'burial.benefit.disburse', metadata: { burial_case_id: String(burialCase._id) }
    });
    burialCase.payout.status = 'awaiting_approval';
    burialCase.payout.approval_request_id = approval._id;
    await burialCase.save();
    return approval;
  }

  static async availableBurialFundAllocations(burialCase, amount, profile) {
    const reserveFloor = Number(profile.funding_rules?.reserve_floor || 0);
    const funds = await Fund.find({ owner_type: 'Chama', owner_id: burialCase.chama_id, kind: { $in: ['case', 'welfare'] } }).lean();
    const caseFundId = burialCase.case_money?.levy_plan_id
      ? (await ContributionPlan.findById(burialCase.case_money.levy_plan_id).select('fund_id').lean())?.fund_id
      : null;
    const orderedFunds = [
      ...funds.filter((fund) => String(fund._id) === String(caseFundId)),
      ...funds.filter((fund) => fund.kind === 'welfare')
    ];
    const seen = new Set();
    const balances = [];
    let welfareTotal = 0;
    for (const fund of orderedFunds) {
      if (!fund.ledger_account_id || seen.has(String(fund.ledger_account_id))) continue;
      seen.add(String(fund.ledger_account_id));
      const account = await FinancialAccount.findOne({ _id: fund.ledger_account_id, owner_type: 'Chama', owner_id: burialCase.chama_id }).select('_id current_balance').lean();
      const balance = Math.max(0, Number(account?.current_balance?.toString?.() ?? account?.current_balance ?? 0));
      balances.push({ account_id: fund.ledger_account_id, kind: fund.kind, balance });
      if (fund.kind === 'welfare') welfareTotal += balance;
    }
    let remaining = Number(amount);
    let welfareRemaining = Math.max(0, welfareTotal - reserveFloor);
    const allocations = [];
    for (const item of balances) {
      const usable = item.kind === 'welfare' ? welfareRemaining : item.balance;
      const available = Math.min(item.balance, usable);
      const draw = Math.min(remaining, available);
      if (draw > 0) allocations.push({ account_id: item.account_id, amount: draw.toFixed(2) });
      if (item.kind === 'welfare') welfareRemaining -= draw;
      remaining -= draw;
      if (remaining <= 0.005) break;
    }
    if (remaining > 0.005) throw new Error(`Burial funds are short by KES ${remaining.toFixed(2)} after preserving the reserve`);
    return allocations;
  }

  static async disburseBurialBenefit(caseId, chamaId, membership, userId) {
    const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
    if (!burialCase) throw new Error('Burial case not found');
    if (!['treasurer', 'chairperson'].includes(membership?.role)) throw new Error('Only the treasurer or chairperson can submit the M-Pesa payout');
    if (String(membership._id) === String(burialCase.member.membership_id)) throw new Error('A member cannot disburse their own family claim');
    const approval = await ApprovalRequest.findOne({ _id: burialCase.payout?.approval_request_id, chama_id: chamaId, resource_type: 'BURIAL_BENEFIT', resource_id: burialCase._id, status: 'approved' });
    if (!approval) throw new Error('Two independent approvals are required before disbursement');
    if (approval.approvals.some((item) => String(item.approver_id) === String(membership._id))) throw new Error('An approver cannot also submit the payout');
    if (!['approved', 'payment_authorized', 'disbursement'].includes(burialCase.status)) throw new Error('Case is not authorized for payment');
    const amount = Number(burialCase.benefit?.approved_amount?.toString?.() ?? burialCase.benefit?.approved_amount);
    const profile = await BurialChamaProfile.findById(burialCase.burial_chama_profile_id);
    const member = await ChamaMembership.findOne({ _id: burialCase.member.membership_id, chama_id: chamaId }).populate('user_id');
    let recipients;
    if (burialCase.deceased.relationship_to_member === 'self') {
      const contacts = await NextOfKin.find({ membership_id: burialCase.member.membership_id, chama_id: chamaId, is_active: true }).lean();
      if (!contacts.length || Math.abs(contacts.reduce((sum, item) => sum + Number(item.share_percentage || 0), 0) - 100) > 0.01) throw new Error('Complete next-of-kin records with shares totaling 100% before a member-death payout');
      recipients = contacts.map((item) => ({ full_name: item.full_name, phone: item.phone, share_percentage: item.share_percentage, amount: (amount * Number(item.share_percentage) / 100).toFixed(2), status: 'queued' }));
      const assigned = recipients.reduce((sum, item) => sum + Number(item.amount), 0);
      recipients[recipients.length - 1].amount = (Number(recipients[recipients.length - 1].amount) + amount - assigned).toFixed(2);
    } else {
      const recipientName = member?.user_id?.name || `${member?.user_id?.first_name || ''} ${member?.user_id?.last_name || ''}`.trim();
      recipients = [{ full_name: recipientName, phone: member?.user_id?.phone || burialCase.member.phone, share_percentage: 100, amount: amount.toFixed(2), status: 'queued' }];
    }
    if (recipients.some((item) => !item.phone)) throw new Error('A verified M-Pesa phone number is required for each recipient');
    let allocations = burialCase.payout.fund_allocations?.length
      ? burialCase.payout.fund_allocations.map((item) => ({ account_id: item.account_id, amount: Number(item.amount?.toString?.() ?? item.amount) }))
      : await this.availableBurialFundAllocations(burialCase, amount, profile);
    if (!burialCase.payout.recipients?.length) {
      let remainingAllocations = allocations.map((item) => ({ ...item }));
      for (const recipient of recipients) {
        let remaining = Number(recipient.amount);
        const recipientAllocations = [];
        for (const fund of remainingAllocations) {
          const draw = Math.min(remaining, fund.amount);
          if (draw > 0) recipientAllocations.push({ account_id: fund.account_id, amount: draw.toFixed(2) });
          fund.amount -= draw;
          remaining -= draw;
          if (remaining <= 0.005) break;
        }
        if (remaining > 0.005) throw new Error('Could not allocate the approved payout across the available burial funds');
        recipient.fund_allocations = recipientAllocations;
      }
      burialCase.payout.recipients = recipients;
      burialCase.payout.fund_allocations = allocations;
    }
    burialCase.payout.status = 'processing';
    burialCase.payout.initiated_by = userId;
    burialCase.payout.recipient_name = recipients.map((item) => item.full_name).join(', ').slice(0, 200);
    burialCase.payout.recipient_phone = recipients[0]?.phone || null;
    burialCase.status = 'disbursement';
    await burialCase.save();
    let failed = false;
    for (const [recipientIndex, recipient] of burialCase.payout.recipients.entries()) {
      if (recipient.conversation_id || recipient.status === 'paid' || recipient.status === 'processing' || recipient.status === 'settling') continue;
      try {
        // Idempotent B2C — the per-recipient key means a retry after a
        // crash replays the existing attempt instead of double-paying a
        // bereaved family. Payee watch applies via the phone number.
        const attempt = await sendB2cPayout({
          // Phone suffix lets a corrected number retry cleanly while an
          // identical retry still dedupes on the same key.
          idempotencyKey: `burial-${burialCase._id}-${recipientIndex}-${String(recipient.phone).replace(/\D/g, '').slice(-9)}`,
          resourceType: 'BURIAL_BENEFIT',
          resourceId: burialCase._id,
          chamaId: burialCase.chama_id,
          membershipId: burialCase.member?.membership_id || null,
          amount: Number(recipient.amount?.toString?.() ?? recipient.amount),
          phoneNumber: recipient.phone,
          remarks: 'Burial benefit / rambirambi',
          occasion: `Burial ${burialCase.case_number}`,
          initiatedBy: userId,
          // Next-of-kin phones aren't chama memberships, so the
          // membership-keyed payee watch can't track them — and this
          // payout already passed the BURIAL_BENEFIT approval quorum.
          // Idempotency still applies; only the cooling-off watch is off.
          enforcePayeeWatch: false,
        });
        recipient.conversation_id = attempt.conversation_id;
        recipient.status = 'processing';
      } catch (error) {
        recipient.status = 'failed';
        recipient.failure_reason = String(error.message || 'M-Pesa payout failed').slice(0, 500);
        failed = true;
      }
      await burialCase.save();
    }
    if (failed) {
      burialCase.payout.status = burialCase.payout.recipients.some((item) => item.status === 'processing') ? 'processing' : 'failed';
      await burialCase.save();
    }
    return burialCase.payout;
  }

  static async reconcileBurialBenefitB2c(result) {
    const conversationId = result?.Result?.ConversationID;
    if (!conversationId) return false;
    const claim = await BurialCase.findOne({ 'payout.recipients.conversation_id': conversationId });
    if (!claim) return false;
    const recipient = claim.payout.recipients.find((item) => item.conversation_id === conversationId);
    if (!recipient) return false;
    const success = Number(result?.Result?.ResultCode) === 0;
    if (!success) {
      recipient.status = 'failed';
      recipient.failure_reason = String(result?.Result?.ResultDesc || 'M-Pesa payout failed').slice(0, 500);
      claim.payout.status = claim.payout.recipients.some((item) => item.status === 'processing' || item.status === 'paid') ? 'processing' : 'failed';
      if (!claim.payout.recipients.some((item) => item.status === 'paid')) claim.status = 'payment_authorized';
      await claim.save();
      return true;
    }
    if (recipient.status === 'paid' || recipient.status === 'settling') return true;
    recipient.status = 'settling';
    await claim.save();
    try {
      const amount = Number(recipient.amount?.toString?.() ?? recipient.amount);
      let transaction = await FinancialTransaction.findOne({ owner_type: 'Chama', owner_id: claim.chama_id, source_type: 'BurialCaseRecipient', source_id: recipient._id, transaction_type: 'burial_benefit_disbursement', status: 'posted' }).select('_id').lean();
      if (!transaction) {
      const posted = await accountingService.post({
        owner_type: 'Chama', owner_id: claim.chama_id, created_by: claim.payout.initiated_by || claim.reported_by,
        transactionType: 'burial_benefit_disbursement', referenceType: 'BURIAL_BENEFIT_DISBURSEMENT',
        source_type: 'BurialCaseRecipient', source_id: recipient._id, caseId: claim._id, amount, currency: claim.benefit?.currency || 'KES',
        externalReference: result?.Result?.ResultParameters?.ResultParameter?.find((item) => item.Key === 'TransactionReceipt')?.Value || null,
        reference: `BURIAL-${claim.case_number}-${String(recipient._id).slice(-8)}`, description: `Bereavement benefit paid to ${recipient.full_name} for case ${claim.case_number}`,
        fundAllocations: recipient.fund_allocations.map((item) => ({ account_id: item.account_id, amount: Number(item.amount?.toString?.() ?? item.amount) }))
      });
      transaction = { _id: posted.transactionId };
      }
      recipient.status = 'paid';
      recipient.receipt = result?.Result?.ResultParameters?.ResultParameter?.find((item) => item.Key === 'TransactionReceipt')?.Value || null;
      claim.payout.mpesa_receipt = recipient.receipt;
      claim.payout.completed_at = new Date();
      claim.case_money.related_transactions.addToSet(transaction._id);
      if (claim.payout.recipients.every((item) => item.status === 'paid')) {
        const previousStatus = claim.status;
        claim.payout.status = 'paid';
        claim.status_history.push({ from: previousStatus, to: 'confirmed', changed_by: claim.payout.initiated_by || claim.reported_by, changed_at: new Date(), note: `All M-Pesa recipients paid; latest receipt ${recipient.receipt || 'confirmed'}` });
        claim.status_history.push({ from: 'confirmed', to: 'closed', changed_by: claim.payout.initiated_by || claim.reported_by, changed_at: new Date() });
        claim.status = 'closed';
        claim.closed_at = new Date();
      } else {
        claim.payout.status = 'processing';
      }
      await claim.save();
      notifyWorkspace('Chama', claim.chama_id, 'BURIAL_PAYOUT_COMPLETED', { message: `Bereavement payout for ${claim.case_number} has been sent to ${recipient.full_name}.`, entityType: 'BurialCase', entityId: claim._id });
      return true;
    } catch (error) {
      claim.payout.status = 'settlement_pending';
      claim.payout.failure_reason = `M-Pesa paid but ledger settlement needs review: ${String(error.message || '').slice(0, 350)}`;
      await claim.save();
      return true;
    }
  }
  /**
   * Create or update burial chama profile
   */
  static async createOrUpdateProfile(chamaId, profileData, userId) {
    try {
      let profile;
      
      const existingProfile = await BurialChamaProfile.findOne({ chama_id: chamaId });
      
      if (existingProfile) {
        // Update existing profile
        profile = await BurialChamaProfile.findByIdAndUpdate(
          existingProfile._id,
          {
            ...profileData,
            updated_by: userId,
            version: existingProfile.version + 1
          },
          { returnDocument: 'after', runValidators: true }
        );
      } else {
        // Create new profile
        profile = new BurialChamaProfile({
          chama_id: chamaId,
          ...profileData,
          created_by: userId
        });
        await profile.save();
      }

      return profile;
    } catch (error) {
      throw new Error(`Failed to create/update burial chama profile: ${error.message}`);
    }
  }

  /**
   * Get burial chama profile
   */
  static async getProfile(chamaId) {
    try {
      const profile = await ensureBurialProfile(chamaId);
      return profile;
    } catch (error) {
      throw new Error(`Failed to get burial chama profile: ${error.message}`);
    }
  }

  /**
   * Activate burial chama profile
   */
  static async activateProfile(chamaId, userId) {
    try {
      const profile = await BurialChamaProfile.findOneAndUpdate(
        { chama_id: chamaId },
        {
          status: 'active',
          activated_at: new Date(),
          activated_by: userId
        },
        { returnDocument: 'after' }
      );

      if (!profile) {
        throw new Error('Burial chama profile not found');
      }

      return profile;
    } catch (error) {
      throw new Error(`Failed to activate burial chama profile: ${error.message}`);
    }
  }

  /**
   * Add beneficiary to a member
   */
  static async addBeneficiary(membershipId, beneficiaryData, userId, requesterRole, chamaId) {
    try {
      const membership = await ChamaMembership.findOne({ _id: membershipId, chama_id: chamaId });
      if (!membership) {
        throw new Error('Membership not found');
      }
      const isOfficial = ['treasurer', 'chairperson', 'secretary', 'committee_member'].includes(requesterRole);
      if (String(membership.user_id) !== String(userId) && !isOfficial) {
        throw new Error('You can only add beneficiaries to your own membership');
      }

      const profile = await ensureBurialProfile(membership.chama_id);

      // Validate beneficiary relationship
      const validation = BurialChamaRulesEngine.validateBeneficiaryRelationship(
        beneficiaryData.relationship,
        profile
      );

      if (!validation.valid) {
        throw new Error(validation.reason);
      }

      const age = beneficiaryData.date_of_birth ? Math.floor((Date.now() - new Date(beneficiaryData.date_of_birth).getTime()) / 31557600000) : null;
      const familyValidation = await BurialChamaRulesEngine.validateFamilyLimit(membershipId, beneficiaryData.relationship, profile, { age, educationStatus: beneficiaryData.education_status });
      if (!familyValidation.valid) throw new Error(familyValidation.reason);

      const nationalIdHash = beneficiaryData.national_id ? hashField(beneficiaryData.national_id) : null;
      if (nationalIdHash && await Beneficiary.exists({ chama_id: membership.chama_id, national_id_hash: nationalIdHash })) throw new Error('This ID is already registered to a dependent in this chama');
      const encryptedId = beneficiaryData.national_id ? encryptField(String(beneficiaryData.national_id).trim()) : null;
      const beneficiary = new Beneficiary({
        ...beneficiaryData,
        // full_name is required by the schema but only rebuilt in a
        // pre('save') hook — which runs AFTER validation — so it must be
        // supplied here or every create fails validation.
        full_name: [beneficiaryData.first_name, beneficiaryData.other_names, beneficiaryData.last_name]
          .filter(Boolean)
          .join(' ')
          .trim(),
        // Members register their own dependants as pending — an official
        // must confirm before the person is under cover. Officials adding
        // on a member's behalf are the confirming authority, so theirs go
        // straight to eligible.
        eligibility_status: isOfficial ? 'eligible' : 'pending_verification',
        national_id: null,
        national_id_encrypted: encryptedId?.ciphertext || null,
        national_id_hash: beneficiaryData.national_id ? hashField(beneficiaryData.national_id) : null,
        national_id_last4: encryptedId?.last4 || null,
        membership_id: membershipId,
        chama_id: membership.chama_id,
        changed_by: userId
      });

      await beneficiary.save();
      return beneficiary;
    } catch (error) {
      throw new Error(`Failed to add beneficiary: ${error.message}`);
    }
  }

  /**
   * Update beneficiary information
   */
  static async updateBeneficiary(beneficiaryId, updateData, userId, requesterRole, chamaId) {
    try {
      const beneficiary = await Beneficiary.findById(beneficiaryId);
      if (!beneficiary) {
        throw new Error('Beneficiary not found');
      }
      if (String(beneficiary.chama_id) !== String(chamaId)) throw new Error('Beneficiary does not belong to this chama workspace');
      const membership = await ChamaMembership.findById(beneficiary.membership_id);
      const isOfficial = ['treasurer', 'chairperson', 'secretary', 'committee_member'].includes(requesterRole);
      if (!membership || (String(membership.user_id) !== String(userId) && !isOfficial)) {
        throw new Error('You can only update beneficiaries on your own membership');
      }

      // Verified dependants are cover records, not drafts: once an official
      // has confirmed them, identity fields (names, relationship, DOB, ID)
      // are locked against self-service edits. The chairperson is the
      // sanctioned override for corrections — a member cannot rewrite who
      // is covered after verification.
      const BENEFICIARY_LOCKED_FIELDS = [
        'first_name', 'last_name', 'other_names', 'relationship',
        'custom_relationship', 'date_of_birth', 'education_status',
        'gender', 'national_id', 'other_identifier', 'identifier_type',
      ];
      const beneficiaryVerified =
        Boolean(beneficiary.approved_at) ||
        ['eligible', 'deceased'].includes(beneficiary.eligibility_status);
      if (beneficiaryVerified && requesterRole !== 'chairperson') {
        // Only an actual value change counts — edit forms that resubmit
        // unchanged fields must not trip the lock.
        const norm = (v) => (v == null ? '' : String(v).trim());
        const dateKey = (v) => {
          if (v == null || v === '') return '';
          const d = v instanceof Date ? v : new Date(v);
          return Number.isNaN(d.getTime()) ? norm(v) : d.toISOString().slice(0, 10);
        };
        const identityChanged = BENEFICIARY_LOCKED_FIELDS.some((f) => {
          if (updateData[f] === undefined) return false;
          const current = f === 'date_of_birth' ? dateKey(beneficiary[f]) : norm(beneficiary[f]);
          const next = f === 'date_of_birth' ? dateKey(updateData[f]) : norm(updateData[f]);
          return current !== next;
        });
        if (identityChanged) {
          throw new Error('This beneficiary is verified — only the chairperson can change identity details. Ask them to unlock it first.');
        }
      }

      // Store previous record for history
      if (updateData.relationship || updateData.date_of_birth || updateData.education_status) {
        const profile = await ensureBurialProfile(membership.chama_id);
        const relationship = updateData.relationship || beneficiary.relationship;
        const dob = updateData.date_of_birth || beneficiary.date_of_birth;
        const age = dob ? Math.floor((Date.now() - new Date(dob).getTime()) / 31557600000) : null;
        const familyValidation = await BurialChamaRulesEngine.validateFamilyLimit(membership._id, relationship, profile, { excludeId: beneficiary._id, age, educationStatus: updateData.education_status || beneficiary.education_status });
        if (!familyValidation.valid) throw new Error(familyValidation.reason);
      }

      const previousBeneficiary = new Beneficiary({
        ...beneficiary.toObject(),
        _id: undefined,
        effective_to: new Date(),
        previous_beneficiary_id: beneficiary._id
      });
      await previousBeneficiary.save();

      // Update current beneficiary
      const updatedBeneficiary = await Beneficiary.findByIdAndUpdate(
        beneficiaryId,
        {
          // findByIdAndUpdate skips pre('save'), so rebuild full_name here
          // when any name part changes.
          full_name: [
            updateData.first_name ?? beneficiary.first_name,
            updateData.other_names ?? beneficiary.other_names,
            updateData.last_name ?? beneficiary.last_name,
          ].filter(Boolean).join(' ').trim(),
          first_name: updateData.first_name,
          last_name: updateData.last_name,
          other_names: updateData.other_names,
          relationship: updateData.relationship,
          custom_relationship: updateData.custom_relationship,
          date_of_birth: updateData.date_of_birth,
          education_status: updateData.education_status,
          gender: updateData.gender,
          phone: updateData.phone,
          email: updateData.email,
          national_id: null,
          other_identifier: updateData.other_identifier,
          identifier_type: updateData.identifier_type,
          residence: updateData.residence,
          county: updateData.county,
          sub_county: updateData.sub_county,
          village: updateData.village,
          changed_by: userId,
          effective_from: new Date()
        },
        { returnDocument: 'after', runValidators: true }
      );

      if (updateData.national_id) {
        const nationalIdHash = hashField(updateData.national_id);
        if (await Beneficiary.exists({ chama_id: membership.chama_id, national_id_hash: nationalIdHash, _id: { $ne: beneficiary._id } })) throw new Error('This ID is already registered to another dependent in this chama');
        const encryptedId = encryptField(String(updateData.national_id).trim());
        updatedBeneficiary.national_id_encrypted = encryptedId.ciphertext;
        updatedBeneficiary.national_id_hash = nationalIdHash;
        updatedBeneficiary.national_id_last4 = encryptedId.last4;
        await updatedBeneficiary.save();
      }
      return updatedBeneficiary;
    } catch (error) {
      throw new Error(`Failed to update beneficiary: ${error.message}`);
    }
  }

  /**
   * Get member beneficiaries
   */
  static async getMemberBeneficiaries(membershipId, userId, requesterRole, chamaId) {
    try {
      const membership = await ChamaMembership.findOne({ _id: membershipId, chama_id: chamaId });
      const isOfficial = ['treasurer', 'chairperson', 'secretary', 'committee_member'].includes(requesterRole);
      if (!membership || (String(membership.user_id) !== String(userId) && !isOfficial)) {
        throw new Error('You can only view beneficiaries on your own membership');
      }
      const beneficiaries = await Beneficiary.find({
        membership_id: membershipId,
        // Members see their pending submissions too — they need to know a
        // dependant is registered but awaiting official confirmation.
        eligibility_status: { $in: ['eligible', 'pending_verification'] },
        $or: [
          { effective_to: null },
          { effective_to: { $gt: new Date() } }
        ]
      }).sort({ relationship: 1, first_name: 1 });

      return beneficiaries;
    } catch (error) {
      throw new Error(`Failed to get member beneficiaries: ${error.message}`);
    }
  }

  /**
   * Confirm or reject a member-submitted beneficiary. Only pending rows can
   * be actioned; confirmation flips them to 'eligible' (under cover),
   * rejection marks them 'rejected' so the member can correct and resubmit.
   */
  static async setBeneficiaryVerification(beneficiaryId, action, userId, requesterRole, chamaId) {
    const isOfficial = ['treasurer', 'chairperson', 'secretary', 'committee_member'].includes(requesterRole);
    if (!isOfficial) {
      throw new Error('Only chama officials can confirm beneficiaries');
    }
    if (!['confirm', 'reject'].includes(action)) {
      throw new Error('Action must be "confirm" or "reject"');
    }
    const beneficiary = await Beneficiary.findOne({ _id: beneficiaryId, chama_id: chamaId });
    if (!beneficiary) {
      throw new Error('Beneficiary not found');
    }
    if (beneficiary.eligibility_status !== 'pending_verification') {
      throw new Error('This beneficiary is not awaiting confirmation');
    }
    beneficiary.eligibility_status = action === 'confirm' ? 'eligible' : 'rejected';
    beneficiary.changed_by = userId;
    if (action === 'confirm') {
      beneficiary.approved_by = userId;
      beneficiary.approved_at = new Date();
    }
    await beneficiary.save();
    return beneficiary;
  }

  /**
   * Create household
   */
  static async createHousehold(chamaId, householdData, userId) {
    try {
      const profile = await ensureBurialProfile(chamaId);

      if (profile.membership_model !== 'household' && profile.membership_model !== 'hybrid') {
        throw new Error('Households can only be created for household or hybrid membership models');
      }

      const members = Array.isArray(householdData.members) ? householdData.members : [];
      const primaryId = String(householdData.primary_member_id || '');
      if (!members.some((item) => String(item.membership_id) === primaryId)) members.push({ membership_id: primaryId, role_in_household: 'head', is_primary_contributor: true });
      await this.validateHouseholdMembers(chamaId, members.map((item) => item.membership_id));
      const household = new Household({
        ...householdData,
        chama_id: chamaId,
        members,
        created_by: userId
      });

      await household.save();
      return household;
    } catch (error) {
      throw new Error(`Failed to create household: ${error.message}`);
    }
  }

  static async updateHousehold(householdId, chamaId, data, userId) {
    const household = await Household.findOne({ _id: householdId, chama_id: chamaId, status: 'active' });
    if (!household) throw new Error('Active household not found');
    const editable = ['household_number', 'household_name', 'primary_phone', 'secondary_phone', 'email', 'residence', 'county', 'sub_county', 'village', 'landmark', 'notes', 'members', 'primary_member_id', 'contribution_config'];
    for (const key of editable) if (data[key] !== undefined) household[key] = data[key];
    if (!Array.isArray(household.members)) household.members = [];
    const primaryId = String(household.primary_member_id);
    if (!household.members.some((item) => String(item.membership_id) === primaryId)) household.members.push({ membership_id: household.primary_member_id, role_in_household: 'head', is_primary_contributor: true });
    household.members = household.members.map((item) => ({ ...item.toObject?.() || item, role_in_household: String(item.membership_id) === primaryId ? 'head' : (item.role_in_household === 'head' ? 'other' : item.role_in_household) }));
    await this.validateHouseholdMembers(chamaId, household.members.map((item) => item.membership_id), household._id);
    household.updated_by = userId;
    await household.save();
    return household;
  }

  static async removeHouseholdMember(householdId, chamaId, membershipId) {
    const household = await Household.findOne({ _id: householdId, chama_id: chamaId, status: 'active' });
    if (!household) throw new Error('Active household not found');
    if (String(household.primary_member_id) === String(membershipId)) throw new Error('Change the household head before removing them');
    household.members = household.members.filter((item) => String(item.membership_id) !== String(membershipId));
    if (household.members.length === 0) throw new Error('A household must retain at least one member');
    household.contribution_config.contribution_split = (household.contribution_config.contribution_split || []).filter((item) => String(item.membership_id) !== String(membershipId));
    if (household.contribution_config.method === 'split_members' && household.contribution_config.contribution_split.length) {
      const total = household.contribution_config.contribution_split.reduce((sum, item) => sum + Number(item.percentage), 0);
      household.contribution_config.contribution_split.forEach((item) => { item.percentage = item.percentage * 100 / total; });
    }
    await household.save();
    return household;
  }

  static async dissolveHousehold(householdId, chamaId, userId) {
    const household = await Household.findOne({ _id: householdId, chama_id: chamaId, status: 'active' });
    if (!household) throw new Error('Active household not found');
    const memberIds = household.members.map((item) => item.membership_id);
    const openCase = await BurialCase.exists({ chama_id: chamaId, 'member.membership_id': { $in: memberIds }, status: { $nin: ['disbursed', 'confirmed', 'closed', 'rejected', 'cancelled'] } });
    if (openCase) throw new Error('Resolve all open welfare cases for household members before dissolving this household');
    household.status = 'dissolved';
    household.dissolved_date = new Date();
    household.updated_by = userId;
    await household.save();
    return household;
  }

  /**
   * Add member to household
   */
  static async addMemberToHousehold(householdId, membershipId, roleData) {
    try {
      const household = await Household.findById(householdId);
      if (!household) {
        throw new Error('Household not found');
      }

      const membership = await ChamaMembership.findById(membershipId);
      if (!membership) {
        throw new Error('Membership not found');
      }

      if (membership.chama_id.toString() !== household.chama_id.toString()) {
        throw new Error('Membership does not belong to the same chama');
      }
      if (membership.status !== 'active' || household.status !== 'active') throw new Error('Only active chama members can be added to an active household');

      // Check if member already in household
      const existingMember = household.members.find(
        m => m.membership_id.toString() === membershipId.toString()
      );

      if (existingMember) {
        throw new Error('Member already in household');
      }

      await this.validateHouseholdMembers(household.chama_id, [membershipId], household._id);

      household.members.push({
        membership_id: membershipId,
        ...roleData
      });

      await household.save();
      return household;
    } catch (error) {
      throw new Error(`Failed to add member to household: ${error.message}`);
    }
  }

  /**
   * Create burial case
   */
  static async createBurialCase(caseData, userId, requesterMembership) {
    try {
      let profile = await BurialChamaProfile.findOne({ $or: [{ _id: caseData.burial_chama_profile_id }, { chama_id: caseData.burial_chama_profile_id }] });
      // Older burial workspaces can exist before their setup wizard has
      // created a profile. Bootstrap the schema defaults for that burial
      // chama so members can report a case; benefit amounts still require
      // the officials to complete the setup and benefit plan.
      if (!profile && mongoose.Types.ObjectId.isValid(caseData.burial_chama_profile_id)) {
        const chama = await Chama.findById(caseData.burial_chama_profile_id)
          .select('chama_type workspace_config.modules')
          .lean();
        const isBurialChama = chama && (
          chama.chama_type === 'burial' ||
          chama.workspace_config?.modules?.includes('burial_welfare')
        );
        if (isBurialChama) {
          profile = await BurialChamaProfile.findOneAndUpdate(
            { chama_id: chama._id },
            { $setOnInsert: { created_by: userId } },
            { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
          );
        }
      }
      if (!profile) {
        throw new Error('Burial chama setup is missing. Ask a chairperson or treasurer to finish the burial setup before reporting a case.');
      }
      if (!requesterMembership || String(requesterMembership.chama_id) !== String(profile.chama_id)) throw new Error('The selected burial chama does not match your active workspace');

      // Idempotent replay: offline-queued reports carry a client-generated
      // key — return the original case instead of creating a duplicate.
      const clientReportId = String(caseData.client_report_id || '').trim();
      if (clientReportId) {
        const existing = await BurialCase.findOne({ chama_id: profile.chama_id, client_report_id: clientReportId }).lean();
        if (existing) return existing;
      }

      // Generate case number
      const caseNumber = await this.generateCaseNumber(profile.chama_id);

    const allowed = ['burial_chama_profile_id', 'client_report_id', 'case_type', 'deceased', 'member', 'claimant', 'documents', 'emergency', 'fundraising', 'funeral_details', 'notes'];
      const safeData = Object.fromEntries(allowed.filter(key => caseData[key] !== undefined).map(key => [key, caseData[key]]));
      safeData.burial_chama_profile_id = profile._id;
      const deceasedFields = ['beneficiary_id', 'first_name', 'last_name', 'other_names', 'full_name', 'relationship_to_member', 'date_of_birth', 'date_of_death', 'national_id', 'cause_of_death'];
      safeData.deceased = Object.fromEntries(deceasedFields.filter((key) => safeData.deceased?.[key] !== undefined).map((key) => [key, safeData.deceased[key]]));
      const claimantFields = ['name', 'relationship', 'phone', 'email', 'national_id'];
      safeData.claimant = Object.fromEntries(claimantFields.filter((key) => safeData.claimant?.[key] !== undefined).map((key) => [key, safeData.claimant[key]]));
      const membershipId = safeData.member?.membership_id || requesterMembership?._id;
      const membership = membershipId && await ChamaMembership.findOne({ _id: membershipId, chama_id: profile.chama_id, status: 'active' }).populate('user_id');
      if (!membership) throw new Error('An active chama membership is required for the reported case');
      if (String(membership.user_id?._id || membership.user_id) !== String(userId) && !['chairperson', 'treasurer', 'secretary'].includes(requesterMembership?.role)) throw new Error('You may only report a case for your own membership');
      const eligibility = await BurialChamaRulesEngine.checkEligibility(membership._id, safeData.deceased?.beneficiary_id || null, profile._id);
      // Reporting a bereavement must remain possible even when the member is
      // still in a waiting period or has a coverage issue. Capture the check
      // at report time for the officials; benefit calculation and payout
      // continue to enforce the configured eligibility rules later.
      safeData.eligibility = {
        is_eligible: eligibility.is_eligible,
        checked_at: eligibility.checked_at || new Date(),
        checked_by: userId,
        waiting_period_satisfied: eligibility.waiting_period_satisfied,
        contribution_status: eligibility.contribution_status,
        arrears_impact: eligibility.arrears_impact,
        reasons: eligibility.reasons || []
      };
      // When the report names a registered dependant, the Beneficiary record
      // is canonical — fill the deceased identity from it so the case can't
      // carry a name/DOB that disagrees with the cover record. Eligibility
      // was already checked against this same beneficiary_id above.
      if (safeData.deceased?.beneficiary_id) {
        const dependant = await Beneficiary.findOne({
          _id: safeData.deceased.beneficiary_id,
          membership_id: membership._id,
          chama_id: profile.chama_id,
        }).lean();
        if (dependant) {
          safeData.deceased.first_name = dependant.first_name;
          safeData.deceased.last_name = dependant.last_name;
          if (dependant.other_names) safeData.deceased.other_names = dependant.other_names;
          if (dependant.full_name) safeData.deceased.full_name = dependant.full_name;
          if (dependant.relationship) safeData.deceased.relationship_to_member = dependant.relationship;
          if (dependant.date_of_birth) safeData.deceased.date_of_birth = dependant.date_of_birth;
        }
      }
      // Hard dedupe — the same person must not be reported twice, whether
      // by the member, an official on their behalf, or both. A dependant
      // already linked to an open case is refused outright; a rejected or
      // cancelled prior case does not block a fresh report.
      if (safeData.deceased?.beneficiary_id) {
        const dependant = await Beneficiary.findById(safeData.deceased.beneficiary_id)
          .select('eligibility_status deceased_case_id').lean();
        if (dependant?.eligibility_status === 'deceased' && dependant.deceased_case_id) {
          const prior = await BurialCase.findById(dependant.deceased_case_id).select('status case_number').lean();
          if (prior && !['rejected', 'cancelled'].includes(prior.status)) {
            throw new Error(`This dependant was already reported under case ${prior.case_number || 'open case'}. Review that case instead of opening a new one.`);
          }
        }
      }
      // A member can only die once — block repeat self-death reports while
      // any earlier case for this membership is still open.
      if (safeData.case_type === 'member_death') {
        const priorSelf = await BurialCase.findOne({
          chama_id: profile.chama_id,
          'member.membership_id': membership._id,
          status: { $nin: ['rejected', 'cancelled', 'closed'] },
        }).select('case_number status').lean();
        if (priorSelf) {
          throw new Error(`A bereavement case (${priorSelf.case_number || priorSelf.status}) is already open for this member.`);
        }
      }
      const deceasedId = String(safeData.deceased?.national_id || '').trim();
      const deceasedIdHash = deceasedId ? hashField(deceasedId) : null;
      const deceasedName = String(safeData.deceased?.full_name || `${safeData.deceased?.first_name || ''} ${safeData.deceased?.last_name || ''}`).trim();
      const duplicateSince = new Date(Date.now() - 365 * 86400000);
      const duplicateQuery = {
        chama_id: profile.chama_id, reported_at: { $gte: duplicateSince },
        status: { $nin: ['rejected', 'cancelled'] },
        $or: [
          ...(deceasedIdHash ? [{ 'deceased.national_id_hash': deceasedIdHash }, { 'deceased.national_id': deceasedId }] : []),
          ...(deceasedName ? [{ $expr: { $eq: [{ $toLower: '$deceased.full_name' }, deceasedName.toLowerCase()] } }] : [])
        ]
      };
      const duplicateCase = duplicateQuery.$or.length ? await BurialCase.findOne(duplicateQuery).select('_id deceased.national_id deceased.national_id_hash deceased.full_name').lean() : null;
      if (duplicateCase) {
        // A matching national ID is the same person — refuse the duplicate.
        // Name-only matches may be different people and stay a fraud flag
        // for officials to review.
        const idMatch = deceasedIdHash && (duplicateCase.deceased?.national_id_hash === deceasedIdHash || duplicateCase.deceased?.national_id === deceasedId);
        if (idMatch) {
          throw new Error('A case for this deceased (matching ID) is already open. Review the existing case instead of reporting again.');
        }
        safeData.fraud_flags = [{
          flag_type: 'duplicate_deceased_name',
          related_case_id: duplicateCase._id,
          note: 'A matching deceased name was claimed within the last 12 months; manual review required.'
        }];
      }
      const memberUser = membership.user_id || {};
      if (deceasedId) {
        const encryptedId = encryptField(deceasedId);
        safeData.deceased.national_id = null;
        safeData.deceased.national_id_encrypted = encryptedId.ciphertext;
        safeData.deceased.national_id_hash = deceasedIdHash;
        safeData.deceased.national_id_last4 = encryptedId.last4;
      }
      const claimantId = String(safeData.claimant?.national_id || '').trim();
      if (claimantId) {
        const encryptedId = encryptField(claimantId);
        safeData.claimant.national_id = null;
        safeData.claimant.national_id_encrypted = encryptedId.ciphertext;
        safeData.claimant.national_id_hash = hashField(claimantId);
        safeData.claimant.national_id_last4 = encryptedId.last4;
      }
      safeData.member = {
        membership_id: membership._id,
        user_id: memberUser._id || membership.user_id,
        first_name: memberUser.first_name || memberUser.name?.split(' ')[0] || 'Member',
        last_name: memberUser.last_name || memberUser.name?.split(' ').slice(1).join(' ') || 'Unknown',
        phone: memberUser.phone || ''
      };
      safeData.deceased = { ...safeData.deceased, date_of_birth: safeData.deceased?.date_of_birth || safeData.deceased?.date_of_death };
      if (Array.isArray(safeData.documents)) safeData.documents = safeData.documents.map(({ document_type, document_url, document_number, notes }) => ({ document_type, document_url, document_number: document_number ? `••••${String(document_number).slice(-4)}` : undefined, notes, status: 'submitted', submitted_at: new Date() }));
      safeData.status = 'documents_pending';
      safeData.status_history = [{ from: null, to: 'documents_pending', changed_by: userId, changed_at: new Date() }];
      const policySnapshot = this.buildPolicySnapshot(profile);
      safeData.policy_version = profile.version || 1;
      safeData.policy_snapshot = policySnapshot;
      const burialCase = new BurialCase({
        ...safeData,
        case_number: caseNumber,
        chama_id: profile.chama_id,
        created_by: userId,
        reported_by: userId
      });

      await burialCase.save();
      // A reported dependant is deceased by definition — take them off the
      // active cover roll and link the record to this case so the member's
      // beneficiary list stays accurate and the death is auditable.
      if (safeData.deceased?.beneficiary_id) {
        await Beneficiary.updateOne(
          { _id: safeData.deceased.beneficiary_id, membership_id: membership._id, eligibility_status: { $ne: 'deceased' } },
          {
            $set: {
              eligibility_status: 'deceased',
              deceased_at: safeData.deceased.date_of_death ? new Date(safeData.deceased.date_of_death) : new Date(),
              deceased_case_id: burialCase._id,
            },
          }
        );
      }
      const deceasedLabel = burialCase.deceased?.full_name
        || [burialCase.deceased?.first_name, burialCase.deceased?.last_name].filter(Boolean).join(' ')
        || 'a member';
      const memberLabel = [burialCase.member?.first_name, burialCase.member?.last_name].filter(Boolean).join(' ') || 'a member';
      notifyWorkspace('Chama', profile.chama_id, 'BURIAL_CASE_OPENED', {
        message: `A bereavement has been reported — ${deceasedLabel} (member: ${memberLabel}), case ${caseNumber}. Leadership will share arrangements and any levy details here.`,
        entityType: 'BurialCase',
        entityId: burialCase._id
      });
      return burialCase;
    } catch (error) {
      throw new Error(`Failed to create burial case: ${error.message}`);
    }
  }

  /**
   * Update burial case status
   */
  static async updateBurialCaseStatus(caseId, chamaId, status, updateData, userId, membership) {
    try {
      const burialCase = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
      if (!burialCase) {
        throw new Error('Burial case not found');
      }

      const role = membership?.role;
      const authorizedRoles = OFFICIAL_ONLY_TARGETS.has(status) ? CASE_OFFICIAL_ROLES : CASE_COMMITTEE_ROLES;
      if (!authorizedRoles.includes(role)) throw new Error('Your role cannot make this case transition');
      if (!(CASE_STATUS_TRANSITIONS[burialCase.status] || []).includes(status)) throw new Error(`Transition from ${burialCase.status} to ${status} is not allowed`);
      if (status === 'verified') {
        if (role !== 'treasurer') throw new Error('Treasurer verification is required at this stage');
        if (String(membership._id) === String(burialCase.member.membership_id)) throw new Error('A claimant cannot verify their own family claim');
        const submittedAndVerified = new Set(burialCase.documents.filter(document => document.status === 'verified').map(document => document.document_type));
        const missing = this.mandatoryCaseDocuments.filter(type => !submittedAndVerified.has(type));
        if (missing.length) throw new Error(`Upload and verify the required evidence first: ${missing.join(', ')}`);
        if ((burialCase.fraud_flags || []).some((flag) => !flag.resolved_at)) throw new Error('A duplicate-claim alert must be reviewed and resolved before verification');
        if (!burialCase.home_visit?.completed) throw new Error('A home visit must be recorded before treasurer verification');
        if (String(burialCase.home_visit.verified_by) === String(userId)) throw new Error('The home-visit verifier and treasurer must be different people');
      }

      const updateFields = {
        status,
        updated_by: userId
      };

      // Add status-specific timestamps and fields
      switch (status) {
        case 'under_review':
          updateFields.under_review_at = new Date();
          break;
        case 'verified':
          updateFields.verified_at = new Date();
          updateFields.verified_by = userId;
          break;
        case 'approved':
          updateFields.approved_at = new Date();
          updateFields.approved_by = userId;
          break;
        case 'rejected':
          updateFields.rejected_at = new Date();
          updateFields.rejected_by = userId;
          if (updateData.rejection_reason) {
            updateFields.rejection_reason = updateData.rejection_reason;
          }
          break;
        case 'closed':
          updateFields.closed_at = new Date();
          updateFields.closed_by = userId;
          break;
      }

      const safeUpdates = {};
      if (status === 'rejected' && typeof updateData.rejection_reason === 'string') safeUpdates.rejection_reason = updateData.rejection_reason.slice(0, 1000);
      if (typeof updateData.notes === 'string') safeUpdates.notes = updateData.notes.slice(0, 2000);
      if (status === 'approved') throw new Error('Committee approval must be reached through committee voting');
      if (['payment_authorized', 'disbursement', 'confirmed', 'closed'].includes(status)) throw new Error('Payout authorization and case closure are handled by the dual-approval M-Pesa payout flow');
      const previousStatus = burialCase.status;
      let dependentToMark = null;
      burialCase.set({ ...updateFields, ...safeUpdates });
      burialCase.status_history.push({ from: previousStatus, to: status, changed_by: userId, changed_at: new Date(), note: safeUpdates.rejection_reason || safeUpdates.notes });
      if (status === 'verified') {
        burialCase.treasurer_verification = { membership_id: membership._id, verified_at: new Date() };
        if (burialCase.deceased?.beneficiary_id) {
          const dependent = await Beneficiary.findOne({ _id: burialCase.deceased.beneficiary_id, membership_id: burialCase.member.membership_id, chama_id: burialCase.chama_id });
          if (!dependent) throw new Error('Claimed dependent does not belong to this membership');
          if (dependent.eligibility_status === 'deceased') throw new Error('This dependent has already been recorded as deceased');
          dependentToMark = dependent;
        }
      }
      const updatedCase = await burialCase.save();
      if (dependentToMark) {
        const marked = await Beneficiary.updateOne(
          { _id: dependentToMark._id, membership_id: burialCase.member.membership_id, chama_id: burialCase.chama_id, eligibility_status: { $ne: 'deceased' } },
          { $set: { eligibility_status: 'deceased', deceased_at: burialCase.deceased.date_of_death, deceased_case_id: burialCase._id } }
        );
        if (!marked.modifiedCount) throw new Error('This dependent was already marked deceased by another claim');
      }

      if (updatedCase && ['approved', 'rejected'].includes(status) && updatedCase.reported_by) {
        notifyWorkspace('Chama', updatedCase.chama_id, status === 'approved' ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED', {
          message: status === 'approved'
            ? `The bereavement case you reported (${updatedCase.case_number}) has been approved.`
            : `The bereavement case you reported (${updatedCase.case_number}) was not approved.${updatedCase.rejection_reason ? ' Reason: ' + String(updatedCase.rejection_reason).slice(0, 120) : ''}`,
          userId: updatedCase.reported_by,
          entityType: 'BurialCase',
          entityId: updatedCase._id
        });
      }
      return updatedCase;
    } catch (error) {
      throw new Error(`Failed to update burial case status: ${error.message}`);
    }
  }

  /**
   * Calculate and set benefit for burial case
   */
  static async calculateCaseBenefit(caseId, chamaId, userId, exGratiaRequested = false, membership = null) {
    try {
      const current = await BurialCase.findOne({ _id: caseId, chama_id: chamaId });
      if (!current) throw new Error('Burial case not found');
      if (!['eligibility_check', 'verified'].includes(current.status)) throw new Error('Case must be verified and in eligibility review before benefit calculation');
      const profile = await BurialChamaProfile.findById(current.burial_chama_profile_id);
      const requiredDocuments = (profile.claim_rules?.required_documents || []).filter(document => document.is_required).map(document => document.document_type);
      const verifiedTypes = new Set(current.documents.filter(document => document.status === 'verified').map(document => document.document_type));
      const missingDocuments = requiredDocuments.filter(type => !verifiedTypes.has(type));
      if (missingDocuments.length) throw new Error(`Required documents are not verified: ${missingDocuments.join(', ')}`);
      const eligibility = await BurialChamaRulesEngine.checkEligibility(current.member.membership_id, current.deceased?.beneficiary_id || null, current.burial_chama_profile_id);
      const arrears = await BurialChamaRulesEngine.checkArrears(current.member.membership_id, profile);
      const arrearsOnlyReason = eligibility.reasons.length > 0 && eligibility.reasons.every((reason) => reason.toLowerCase().includes('arrears'));
      const partialDefault = arrears.has_arrears && arrears.arrears_months < Number(profile.arrears_policy?.suspension_threshold_months || 3);
      const exGratia = Boolean(exGratiaRequested) && ['treasurer', 'chairperson', 'secretary'].includes(membership?.role) && eligibility.waiting_period_satisfied && arrearsOnlyReason && partialDefault;
      if (!eligibility.is_eligible && !exGratia) throw new Error(`Member is not eligible: ${eligibility.reasons.join('; ')}`);
      if (arrears.has_arrears && profile.arrears_policy.effect === 'suspend' && (profile.arrears_policy.arrears_threshold_type !== 'amount' || (profile.arrears_policy.arrears_threshold && new Decimal(arrears.arrears_amount).gt(profile.arrears_policy.arrears_threshold.toString()))) && !exGratia) throw new Error('Member arrears suspend benefit eligibility');
      const benefitCalculation = await BurialChamaRulesEngine.calculateBenefit(caseId);
      let approvedAmount = new Decimal(benefitCalculation.calculated_amount);
      if (exGratia) approvedAmount = approvedAmount.div(2);
      const benefitCap = profile.funding_rules?.maximum_benefit_per_case;
      if (benefitCap && approvedAmount.gt(benefitCap.toString())) approvedAmount = new Decimal(benefitCap.toString());
      const finance = await financeService.getSummary('Chama', current.chama_id);
      const fundAvailable = Number(finance.fund_available_for_cases ?? 0);
      const fundingModel = profile.funding_rules?.funding_model || 'fixed_annual';
      const hybridLimit = Number(profile.funding_rules?.hybrid_fund_limit || 0);
      const available = fundingModel === 'per_death_levy'
        ? 0
        : fundingModel === 'hybrid' && hybridLimit > 0
          ? Math.min(fundAvailable, hybridLimit)
          : fundAvailable;
      const reserve = Number(finance.fund_reserve_floor ?? profile.funding_rules?.reserve_floor ?? 0);
      const shortfall = Decimal.max(approvedAmount.minus(available), 0);

      const previousStatus = current.status;
      current.benefit = {
        calculated_amount: benefitCalculation.calculated_amount,
        approved_amount: approvedAmount.toFixed(2),
        currency: benefitCalculation.currency,
        calculation_method: benefitCalculation.calculation_method,
        calculation_details: { ...benefitCalculation.calculation_details, ...(exGratia ? { ex_gratia: true, standard_entitlement: benefitCalculation.calculated_amount, reduction_percentage: 50 } : {}) },
        ex_gratia: exGratia
      };
      current.status = 'benefit_calculated';
      current.eligibility = { is_eligible: eligibility.is_eligible || exGratia, checked_at: new Date(), checked_by: userId, waiting_period_satisfied: eligibility.waiting_period_satisfied, contribution_status: eligibility.contribution_status, arrears_impact: exGratia ? 'ex_gratia_50_percent' : eligibility.arrears_impact, reasons: eligibility.reasons };
      current.case_money.funding_model = fundingModel;
      current.case_money.approved_benefit = mongoose.Types.Decimal128.fromString(approvedAmount.toFixed(2));
      current.case_money.fund_balance_before = mongoose.Types.Decimal128.fromString(Number(finance.welfare_fund_balance || 0).toFixed(2));
      current.case_money.reserve_floor = mongoose.Types.Decimal128.fromString(reserve.toFixed(2));
      current.case_money.surplus_shortfall = mongoose.Types.Decimal128.fromString(shortfall.toFixed(2));
      current.status_history.push({ from: previousStatus, to: 'benefit_calculated', changed_by: userId, changed_at: new Date() });
      await current.save();
      return current;
    } catch (error) {
      throw new Error(`Failed to calculate case benefit: ${error.message}`);
    }
  }

  /**
   * Submit committee vote for burial case
   */
  static async submitCommitteeVote(caseId, voteData, userId) {
    try {
      const burialCase = await BurialCase.findById(caseId);
      if (!burialCase) {
        throw new Error('Burial case not found');
      }

      const membership = await ChamaMembership.findOne({
        user_id: userId,
        chama_id: burialCase.chama_id,
        status: 'active'
      });

      if (!membership) {
        throw new Error('User is not a member of this chama');
      }
      if (!['chairperson', 'treasurer', 'secretary', 'committee_member'].includes(membership.role)) throw new Error('Only committee members may vote on burial cases');
      if (String(membership.user_id) === String(burialCase.member.user_id)) throw new Error('A member cannot vote on their own family claim');
      if (!['yes', 'no', 'abstain'].includes(voteData.vote)) throw new Error('Vote must be yes, no, or abstain');
      if (burialCase.status !== 'committee_review') throw new Error('Case is not open for committee voting');

      // Check if already voted
      const existingVote = burialCase.committee_review.votes.find(
        v => v.committee_member_id.toString() === membership._id.toString()
      );

      if (existingVote) {
        throw new Error('Member has already voted');
      }

      burialCase.committee_review.votes.push({
        committee_member_id: membership._id,
        vote: voteData.vote,
        comments: voteData.comments
      });

      const profile = await BurialChamaProfile.findById(burialCase.burial_chama_profile_id);
      const committeeRoles = profile?.committee_rules?.structure || [];
      const configuredCount = committeeRoles.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
      const committeeSize = configuredCount || await ChamaMembership.countDocuments({ chama_id: burialCase.chama_id, status: 'active', role: { $in: ['chairperson', 'treasurer', 'secretary', 'committee_member'] } });
      const quorumRule = profile?.committee_rules?.quorum_requirements || 'simple_majority';
      const quorumRatio = quorumRule === 'two_thirds' ? 2 / 3 : quorumRule === 'three_quarters' ? 3 / 4 : quorumRule === 'custom' ? (Number(profile?.committee_rules?.custom_quorum_percentage) || 50) / 100 : 0.5;
      const quorumMet = burialCase.committee_review.votes.length >= Math.ceil(committeeSize * quorumRatio);
      burialCase.committee_review.quorum_met = quorumMet;
      const totalVotes = burialCase.committee_review.votes.length;
      const yesVotes = burialCase.committee_review.votes.filter(v => v.vote === 'yes').length;
      const noVotes = burialCase.committee_review.votes.filter(v => v.vote === 'no').length;

      const threshold = profile?.committee_rules?.voting_method === 'unanimous' ? 1 : profile?.committee_rules?.voting_method === 'two_thirds' ? 2 / 3 : 0.5;
      if (quorumMet && yesVotes + noVotes > 0) {
        burialCase.committee_review.approved = yesVotes / (yesVotes + noVotes) >= threshold;
        if (burialCase.committee_review.approved) {
          const previousStatus = burialCase.status;
          burialCase.status = 'approved';
          burialCase.approved_by = userId;
          burialCase.approved_at = new Date();
          burialCase.status_history.push({ from: previousStatus, to: 'approved', changed_by: userId, changed_at: new Date() });
        }
      }

      await burialCase.save();
      if (burialCase.status === 'approved') {
        const profile = await BurialChamaProfile.findById(burialCase.burial_chama_profile_id);
        await this.createCaseLevyObligations(burialCase, profile);
        await this.createCaseHarambee(burialCase, profile, userId);
      }
      return burialCase;
    } catch (error) {
      throw new Error(`Failed to submit committee vote: ${error.message}`);
    }
  }

  /**
   * Request penalty waiver
   */
  static async requestPenaltyWaiver(waiverData, userId) {
    try {
      const waiver = new PenaltyWaiver({
        ...waiverData,
        approval: {
          ...waiverData.approval,
          requested_by: userId,
          requested_at: new Date()
        },
        created_by: userId
      });

      await waiver.save();
      return waiver;
    } catch (error) {
      throw new Error(`Failed to request penalty waiver: ${error.message}`);
    }
  }

  /**
   * Approve penalty waiver
   */
  static async approvePenaltyWaiver(waiverId, chamaId, approvalData, userId) {
    try {
      const waiver = await PenaltyWaiver.findOne({ _id: waiverId, chama_id: chamaId });
      if (!waiver) {
        throw new Error('Penalty waiver not found');
      }

      if (waiver.approval.status !== 'pending') {
        throw new Error('Waiver is not in pending status');
      }
      if (!['approved', 'rejected'].includes(approvalData.status)) {
        throw new Error('Waiver decision must be approved or rejected');
      }
      if (approvalData.status === 'rejected' && !String(approvalData.rejection_reason || '').trim()) {
        throw new Error('A reason is required when declining a waiver');
      }

      let obligation = null;
      let updatedExpected = null;
      let updatedObligationStatus = null;
      if (approvalData.status === 'approved') {
        obligation = await ContributionObligation.findOne({ _id: waiver.obligation_id, owner_type: 'Chama', owner_id: chamaId });
        if (!obligation) throw new Error('The contribution penalty linked to this waiver could not be found');
        const requestedWaiver = new Decimal(waiver.waiver?.waived_amount?.toString?.() || waiver.waiver?.waived_amount || 0);
        const currentExpected = new Decimal(obligation.expected_amount?.toString?.() || obligation.expected_amount || 0);
        const alreadyPaid = new Decimal(obligation.paid_amount?.toString?.() || obligation.paid_amount || 0);
        const currentOutstanding = currentExpected.minus(alreadyPaid).max(0);
        if (!requestedWaiver.gt(0) || requestedWaiver.gt(currentOutstanding)) {
          throw new Error('The requested waiver exceeds the unpaid penalty balance');
        }
        updatedExpected = currentExpected.minus(requestedWaiver).toDecimalPlaces(2);
        updatedObligationStatus = updatedExpected.lte(alreadyPaid) ? (alreadyPaid.gt(0) ? 'paid' : 'cancelled') : obligation.status;
      }

      const updatedWaiver = await PenaltyWaiver.findOneAndUpdate(
        { _id: waiverId, chama_id: chamaId, 'approval.status': 'pending' },
        {
          'approval.status': approvalData.status,
          'approval.approved_by': userId,
          'approval.approved_at': new Date(),
          'approval.approval_role': approvalData.approval_role,
          'approval.rejection_reason': approvalData.status === 'rejected' ? String(approvalData.rejection_reason).trim().slice(0, 500) : null
        },
        { returnDocument: 'after' }
      );
      if (!updatedWaiver) throw new Error('Waiver was already decided by another official');

      if (approvalData.status === 'approved') {
        const expectedAmount = mongoose.Types.Decimal128.fromString(updatedExpected.toFixed(2));
        const waiverNote = `Penalty waiver ${waiver._id} approved: KES ${waiver.waiver.waived_amount.toString()} waived.`;
        const updatedObligation = await ContributionObligation.updateOne(
          { _id: obligation._id, owner_type: 'Chama', owner_id: chamaId, expected_amount: obligation.expected_amount, paid_amount: obligation.paid_amount },
          {
            $set: {
              expected_amount: expectedAmount,
              status: updatedObligationStatus,
              notes: `${obligation.notes || ''}${obligation.notes ? ' | ' : ''}${waiverNote}`.slice(-500)
            }
          }
        );
        if (!updatedObligation.modifiedCount) {
          await PenaltyWaiver.updateOne({ _id: waiver._id, 'approval.status': 'approved', 'approval.approved_by': userId }, { $set: { 'approval.status': 'pending', 'approval.approved_by': null, 'approval.approved_at': null, 'approval.approval_role': null } });
          throw new Error('The penalty balance changed during review. Refresh and review the current balance.');
        }
      }

      return updatedWaiver;
    } catch (error) {
      throw new Error(`Failed to approve penalty waiver: ${error.message}`);
    }
  }

  /**
   * Create meeting record
   */
  static async createMeetingRecord(meetingData, userId) {
    try {
      const profile = await ensureBurialProfile(meetingData.chama_id);

      // Generate meeting number
      const meetingNumber = await this.generateMeetingNumber(meetingData.chama_id);

      const meeting = new MeetingRecord({
        ...meetingData,
        meeting_number: meetingNumber,
        called_by: userId,
        created_by: userId
      });

      await meeting.save();
      return meeting;
    } catch (error) {
      throw new Error(`Failed to create meeting record: ${error.message}`);
    }
  }

  /**
   * Update member communication preferences
   */
  static async updateCommunicationPreferences(membershipId, preferencesData, userId) {
    try {
      let preferences;

      const existing = await MemberCommunicationPreferences.findOne({ membership_id: membershipId });

      if (existing) {
        preferences = await MemberCommunicationPreferences.findByIdAndUpdate(
          membershipId,
          {
            ...preferencesData,
            last_updated_by: userId,
            preferences_confirmed_at: new Date()
          },
          { returnDocument: 'after', runValidators: true }
        );
      } else {
        const membership = await ChamaMembership.findById(membershipId);
        if (!membership) {
          throw new Error('Membership not found');
        }

        preferences = new MemberCommunicationPreferences({
          membership_id: membershipId,
          chama_id: membership.chama_id,
          user_id: membership.user_id,
          ...preferencesData,
          last_updated_by: userId,
          preferences_confirmed_at: new Date()
        });

        await preferences.save();
      }

      return preferences;
    } catch (error) {
      throw new Error(`Failed to update communication preferences: ${error.message}`);
    }
  }

  /**
   * Get chama statistics
   */
  static async getChamaStatistics(chamaId) {
    try {
      const profile = await ensureBurialProfile(chamaId);

      const totalMembers = await ChamaMembership.countDocuments({
        chama_id: chamaId,
        status: 'active'
      });

      const totalBeneficiaries = await Beneficiary.countDocuments({
        chama_id: chamaId,
        eligibility_status: 'eligible'
      });

      const activeCases = await BurialCase.countDocuments({
        chama_id: chamaId,
        status: { $in: ['reported', 'under_review', 'verified', 'benefit_calculated', 'committee_review'] }
      });

      const completedCases = await BurialCase.countDocuments({
        chama_id: chamaId,
        status: 'closed'
      });

      const totalHouseholds = await Household.countDocuments({
        chama_id: chamaId,
        status: 'active'
      });

      return {
        total_members: totalMembers,
        total_beneficiaries: totalBeneficiaries,
        active_cases: activeCases,
        completed_cases: completedCases,
        total_households: totalHouseholds,
        membership_model: profile.membership_model,
        profile_status: profile.status
      };
    } catch (error) {
      throw new Error(`Failed to get chama statistics: ${error.message}`);
    }
  }

  static async assignMembershipClass(chamaId, membershipId, className, assignedByMembershipId) {
    const profile = await ensureBurialProfile(chamaId);
    const targetClass = (profile.membership_classes || []).find(
      (item) => item.is_active !== false && item.name.toLowerCase() === String(className || '').trim().toLowerCase()
    );
    if (!targetClass) throw new Error('Choose an active membership class configured for this chama');
    const membership = await ChamaMembership.findOneAndUpdate(
      { _id: membershipId, chama_id: chamaId },
      { $set: { burial_membership_class: targetClass.name.toLowerCase(), burial_class_assigned_at: new Date(), burial_class_assigned_by: assignedByMembershipId } },
      { new: true, runValidators: true }
    );
    if (!membership) throw new Error('Membership not found in this burial chama');
    return membership;
  }

  /**
   * Arrears ageing report — outstanding contribution balances bucketed by days
   * overdue (0-30 / 31-60 / 61-90 / 90+). Officials see every member; plain
   * members only see their own row plus the aggregate buckets.
   */
  static async getArrearsAgeing(chamaId, membershipId, role) {
    const privileged = ['chairperson', 'treasurer', 'secretary', 'committee_member'].includes(role);
    const now = new Date();
    const DAY_MS = 86400000;

    const obligations = await ContributionObligation.find({
      owner_type: 'Chama',
      owner_id: chamaId,
      participant_type: 'ChamaMembership',
      status: { $in: ['pending', 'partially_paid', 'overdue'] },
      due_date: { $lt: now },
    }).select('participant_id expected_amount paid_amount due_date').lean();

    const bucketOf = (days) => (days <= 30 ? '0-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+');
    const buckets = {
      '0-30': { obligations: 0, amount: new Decimal(0) },
      '31-60': { obligations: 0, amount: new Decimal(0) },
      '61-90': { obligations: 0, amount: new Decimal(0) },
      '90+': { obligations: 0, amount: new Decimal(0) },
    };
    const byMember = new Map();

    for (const ob of obligations) {
      const balance = new Decimal(ob.expected_amount?.toString?.() || 0)
        .minus(new Decimal(ob.paid_amount?.toString?.() || 0));
      if (!balance.gt(0)) continue;
      const days = Math.max(0, Math.floor((now - new Date(ob.due_date)) / DAY_MS));
      const bucket = bucketOf(days);
      buckets[bucket].obligations += 1;
      buckets[bucket].amount = buckets[bucket].amount.plus(balance);

      const key = String(ob.participant_id);
      const entry = byMember.get(key) || {
        participant_id: ob.participant_id,
        outstanding: new Decimal(0),
        obligations: 0,
        oldest_days: 0,
        bucket: '0-30',
      };
      entry.outstanding = entry.outstanding.plus(balance);
      entry.obligations += 1;
      if (days > entry.oldest_days) {
        entry.oldest_days = days;
        entry.bucket = bucket;
      }
      byMember.set(key, entry);
    }

    const membershipIds = [...byMember.keys()];
    const memberships = await ChamaMembership.find({ _id: { $in: membershipIds } })
      .select('_id user_id role')
      .populate('user_id', 'name phone')
      .lean();
    const memberMap = new Map(memberships.map((m) => [String(m._id), m]));

    let totalOutstanding = new Decimal(0);
    const members = [...byMember.values()].map((e) => {
      totalOutstanding = totalOutstanding.plus(e.outstanding);
      const m = memberMap.get(String(e.participant_id));
      return {
        membership_id: e.participant_id,
        member_name: m?.user_id?.name || 'Member',
        member_phone: privileged ? m?.user_id?.phone || null : null,
        role: m?.role || null,
        outstanding: e.outstanding.toFixed(2),
        obligations: e.obligations,
        oldest_days_overdue: e.oldest_days,
        bucket: e.bucket,
        is_self: String(e.participant_id) === String(membershipId),
      };
    });
    members.sort((a, b) => Number(b.outstanding) - Number(a.outstanding));

    return {
      chama_id: chamaId,
      generated_at: now,
      buckets: Object.fromEntries(
        Object.entries(buckets).map(([k, v]) => [k, { obligations: v.obligations, amount: v.amount.toFixed(2) }])
      ),
      totals: {
        members_in_arrears: members.length,
        total_outstanding: totalOutstanding.toFixed(2),
      },
      members: privileged ? members : members.filter((m) => m.is_self),
      is_official: privileged,
    };
  }

  /**
   * Send arrears reminders to every member with overdue balances. Deduped to
   * once per member per calendar month via each obligation's reminder_log.
   * Officials only.
   */
  static async sendArrearsReminders(chamaId, membershipId, role, userId) {
    const OFFICIALS = ['chairperson', 'treasurer', 'secretary'];
    if (!OFFICIALS.includes(role)) throw new Error('Only officials can send arrears reminders');
    return this.dispatchArrearsReminders(chamaId, userId);
  }

  /**
   * Core arrears-reminder dispatch — no role gate. Called by the officials
   * endpoint (above) and by the daily burialArrearsReminders job (userId null).
   * Deduped to once per member per calendar month via reminder_log.
   */
  static async dispatchArrearsReminders(chamaId, userId = null) {
    const now = new Date();
    const DAY_MS = 86400000;
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const kind = `arrears_reminder_${monthKey}`;

    const obligations = await ContributionObligation.find({
      owner_type: 'Chama',
      owner_id: chamaId,
      participant_type: 'ChamaMembership',
      status: { $in: ['pending', 'partially_paid', 'overdue'] },
      due_date: { $lt: now },
    }).select('participant_id expected_amount paid_amount due_date reminder_log');

    const byMember = new Map();
    for (const ob of obligations) {
      const balance = new Decimal(ob.expected_amount?.toString?.() || 0)
        .minus(new Decimal(ob.paid_amount?.toString?.() || 0));
      if (!balance.gt(0)) continue;
      const key = String(ob.participant_id);
      const entry = byMember.get(key) || { obligations: [], outstanding: new Decimal(0), oldest: 0 };
      entry.obligations.push(ob);
      entry.outstanding = entry.outstanding.plus(balance);
      entry.oldest = Math.max(entry.oldest, Math.floor((now - new Date(ob.due_date)) / DAY_MS));
      byMember.set(key, entry);
    }

    let reminded = 0;
    let alreadySent = 0;
    const kes = (d) => `KES ${d.toFixed(2)}`;

    for (const [participantId, entry] of byMember) {
      const claimed = [];
      for (const ob of entry.obligations) {
        const res = await ContributionObligation.updateOne(
          { _id: ob._id, 'reminder_log.kind': { $ne: kind } },
          { $push: { reminder_log: { kind, sent_at: now } } }
        );
        if ((res.modifiedCount ?? res.nModified ?? 0) === 1) claimed.push(ob._id);
      }
      if (!claimed.length) { alreadySent += 1; continue; }

      try {
        const notification = await notificationService.createNotification({
          chamaId,
          recipientMembershipId: participantId,
          notificationType: 'CONTRIBUTION_OVERDUE',
          title: 'Contribution arrears reminder',
          message: `You have ${kes(entry.outstanding)} in overdue contributions (${entry.obligations.length} item${entry.obligations.length === 1 ? '' : 's'}), oldest ${entry.oldest} day${entry.oldest === 1 ? '' : 's'} overdue. Please clear them to remain in good standing.`,
          metadata: {
            arrears_amount: entry.outstanding.toFixed(2),
            obligation_count: entry.obligations.length,
            oldest_days_overdue: entry.oldest,
            reminder_month: monthKey,
          },
          relatedEntityType: 'Chama',
          relatedEntityId: chamaId,
          actionUrl: `/workspace/${chamaId}/my-chama`,
          actionText: 'View my contributions',
          priority: 'high',
          requiresAction: true,
          sentBy: userId,
          eventSource: 'burial_arrears_reminder',
        });
        if (notification) reminded += 1;
        else {
          await ContributionObligation.updateMany(
            { _id: { $in: claimed } },
            { $pull: { reminder_log: { kind } } }
          );
          alreadySent += 1;
        }
      } catch (err) {
        await ContributionObligation.updateMany(
          { _id: { $in: claimed } },
          { $pull: { reminder_log: { kind } } }
        ).catch(() => {});
        console.warn(`[burialChama] arrears reminder failed for ${participantId}:`, err.message);
      }
    }

    return { month: monthKey, reminded, already_sent: alreadySent, members_in_arrears: byMember.size };
  }

  /**
   * Freeze the decision-relevant profile configuration onto a case so the
   * policy version used at assessment survives later profile edits.
   */
  static buildPolicySnapshot(profile) {
    const KEYS = [
      'membership_model', 'funding_rules', 'family_rules', 'exit_policy',
      'membership_classes', 'contribution_components', 'joining_rules',
      'waiting_period_rules', 'beneficiary_categories', 'grace_period_rules',
      'penalty_policy', 'arrears_policy', 'contribution_rules',
      'eligibility_rules', 'claim_rules', 'approval_rules', 'committee_rules',
      'payment_rules',
    ];
    const obj = typeof profile?.toObject === 'function' ? profile.toObject() : (profile || {});
    const config = {};
    for (const key of KEYS) {
      if (obj[key] !== undefined) config[key] = obj[key];
    }
    return {
      profile_id: obj._id || null,
      profile_version: obj.version || 1,
      snapshotted_at: new Date(),
      config,
    };
  }

  /**
   * Burial Chama Command Centre — one aggregated payload for the officials'
   * operations dashboard. Officials/auditors only; plain members get a 403.
   * All reads are lean counts/lists capped for dashboard use.
   */
  static async getCommandCentre(chamaId, membershipId, role) {
    const privileged = ['chairperson', 'treasurer', 'secretary', 'committee_member', 'auditor'].includes(role);
    if (!privileged) throw new Error('Only officials can view the command centre');

    const CASE_ATTENTION_STATUSES = new Set([
      'reported', 'documents_pending', 'documentation_required', 'under_review',
      'eligibility_check', 'treasurer_verification', 'benefit_calculated',
      'committee_review', 'chairman_secretary_approval', 'appeal',
    ]);
    const PAYOUT_PENDING_STATUSES = new Set([
      'approved_for_payment', 'payment_authorized', 'approved', 'disbursement',
    ]);
    const CLOSED_STATUSES = new Set(['disbursed', 'confirmed', 'closed', 'rejected', 'cancelled']);

    const [membershipAgg, beneficiaryCounts, householdCount, cases, arrears, finance, campaigns] = await Promise.all([
      ChamaMembership.aggregate([
        { $match: { chama_id: new mongoose.Types.ObjectId(chamaId) } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Beneficiary.aggregate([
        { $match: { chama_id: new mongoose.Types.ObjectId(chamaId) } },
        { $group: { _id: '$eligibility_status', count: { $sum: 1 } } },
      ]),
      Household.countDocuments({ chama_id: chamaId, status: 'active' }),
      BurialCase.find({ chama_id: chamaId })
        .select('status case_number reported_at deceased.full_name payout.status benefit.approved_amount')
        .sort({ reported_at: -1 })
        .limit(300)
        .lean(),
      this.getArrearsAgeing(chamaId, membershipId, role).catch(() => null),
      financeService.getSummary('Chama', chamaId).catch(() => null),
      BurialFundraisingCampaign.find({ chama_id: chamaId, status: 'active' })
        .select('title raised_amount goal_amount')
        .limit(20)
        .lean(),
    ]);

    const byStatus = {};
    let membersTotal = 0;
    for (const row of membershipAgg) {
      byStatus[row._id || 'unknown'] = row.count;
      membersTotal += row.count;
    }

    const beneficiaries = { total: 0, pending_verification: 0, eligible: 0 };
    for (const row of beneficiaryCounts) {
      beneficiaries.total += row.count;
      if (row._id === 'pending_verification') beneficiaries.pending_verification = row.count;
      if (row._id === 'eligible') beneficiaries.eligible = row.count;
    }

    const caseBuckets = {
      total: cases.length,
      open: 0,
      awaiting_review: 0,
      committee: 0,
      payout_pending: 0,
      settled: 0,
    };
    const attention = [];
    for (const c of cases) {
      const status = c.status || 'reported';
      if (CLOSED_STATUSES.has(status)) { caseBuckets.settled += 1; continue; }
      caseBuckets.open += 1;
      if (CASE_ATTENTION_STATUSES.has(status)) {
        caseBuckets.awaiting_review += 1;
        attention.push({
          case_id: c._id,
          case_number: c.case_number,
          deceased_name: c.deceased?.full_name || null,
          status,
          reported_at: c.reported_at,
          stage: 'review',
        });
      } else if (PAYOUT_PENDING_STATUSES.has(status) || ['awaiting_approval', 'processing', 'settlement_pending', 'paid'].includes(c.payout?.status)) {
        caseBuckets.payout_pending += 1;
        attention.push({
          case_id: c._id,
          case_number: c.case_number,
          deceased_name: c.deceased?.full_name || null,
          status,
          payout_status: c.payout?.status || null,
          approved_amount: c.benefit?.approved_amount ?? c.payout?.amount ?? null,
          reported_at: c.reported_at,
          stage: 'payout',
        });
      } else {
        caseBuckets.committee += 1;
      }
    }
    // Oldest open cases first — they have been waiting longest.
    attention.sort((a, b) => new Date(a.reported_at || 0) - new Date(b.reported_at || 0));

    const arrearsMembers = (arrears?.members || []).slice(0, 5).map((m) => ({
      membership_id: m.membership_id,
      member_name: m.member_name,
      outstanding: m.outstanding,
      bucket: m.bucket,
      oldest_days_overdue: m.oldest_days_overdue,
    }));

    const fund = finance
      ? {
          welfare_balance: finance.welfare_fund_balance ?? null,
          available_for_cases: finance.fund_available_for_cases ?? null,
          below_reserve: Boolean(finance.fund_below_reserve),
        }
      : null;

    const raised = campaigns.reduce((sum, c) => sum + Number(c.raised_amount || 0), 0);
    const goal = campaigns.reduce((sum, c) => sum + Number(c.goal_amount || 0), 0);

    return {
      chama_id: chamaId,
      generated_at: new Date(),
      members: { total: membersTotal, by_status: byStatus, active: byStatus.active || 0 },
      cover: {
        households: householdCount,
        beneficiaries: beneficiaries.total,
        pending_verification: beneficiaries.pending_verification,
      },
      cases: { ...caseBuckets, attention: attention.slice(0, 8) },
      arrears: arrears
        ? {
            members_in_arrears: arrears.totals?.members_in_arrears ?? 0,
            total_outstanding: arrears.totals?.total_outstanding ?? '0',
            top_members: arrearsMembers,
          }
        : null,
      fund,
      fundraising: { active_campaigns: campaigns.length, raised: String(raised), goal: String(goal) },
    };
  }

  /**
   * Helper: Generate case number
   */
  static async generateCaseNumber(chamaId) {
    const count = await BurialCase.countDocuments({ chama_id: chamaId });
    const year = new Date().getFullYear();
    return `BC-${chamaId.toString().slice(-4)}-${year}-${String(count + 1).padStart(4, '0')}`;
  }

  /**
   * Helper: Generate meeting number
   */
  static async generateMeetingNumber(chamaId) {
    const count = await MeetingRecord.countDocuments({ chama_id: chamaId });
    const year = new Date().getFullYear();
    return `MT-${chamaId.toString().slice(-4)}-${year}-${String(count + 1).padStart(4, '0')}`;
  }
}

export default BurialChamaService;
