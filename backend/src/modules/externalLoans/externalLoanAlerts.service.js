import ChamaMembership from '../../models/ChamaMembership.js';
import ExternalLoanPolicy from '../../models/ExternalLoanPolicy.js';
import MemberDisbursement from '../../models/MemberDisbursement.js';
import notificationService from '../../services/notification.service.js';
import { enabledChamaIdSet } from '../../jobs/moduleGate.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const LEADERSHIP_ROLES = ['chairperson', 'treasurer'];

async function claimAlert(recordId, alertKey, alertType) {
  const claimed = await MemberDisbursement.findOneAndUpdate(
    { _id: recordId, alertHistory: { $not: { $elemMatch: { alertKey } } } },
    { $push: { alertHistory: { $each: [{ alertKey, alertType, status: 'pending', createdAt: new Date() }], $slice: -200 } } },
    { new: true },
  );
  if (claimed) return claimed;
  const staleBefore = new Date(Date.now() - 30 * 60 * 1000);
  return MemberDisbursement.findOneAndUpdate(
    { _id: recordId, alertHistory: { $elemMatch: { alertKey, status: 'pending', createdAt: { $lte: staleBefore } } } },
    { $set: { 'alertHistory.$.createdAt': new Date() } },
    { new: true },
  );
}

async function completeAlert(recordId, alertKey) {
  await MemberDisbursement.updateOne(
    { _id: recordId, 'alertHistory.alertKey': alertKey },
    { $set: { 'alertHistory.$.status': 'sent', 'alertHistory.$.sentAt': new Date() } },
  );
}

async function releaseAlert(recordId, alertKey) {
  await MemberDisbursement.updateOne({ _id: recordId }, { $pull: { alertHistory: { alertKey } } });
}

async function alertRecipients(record) {
  const memberships = await ChamaMembership.find({
    chama_id: record.chamaId,
    status: 'active',
    $or: [{ _id: record.membershipId }, { role: { $in: LEADERSHIP_ROLES } }],
  }).select('_id').lean();
  return [...new Set(memberships.map((membership) => String(membership._id)))];
}

async function sendRepaymentAlert(record, alertKey, details) {
  const claimed = await claimAlert(record._id, alertKey, details.type);
  if (!claimed) return false;
  try {
    const recipients = await alertRecipients(record);
    if (recipients.length) {
      const amount = Math.round(Number(details.amount || 0) * 100) / 100;
      await notificationService.sendDomainEventNotification({
        domainEvent: 'LOAN_REPAYMENT_OVERDUE',
        chamaId: record.chamaId,
        eventSource: 'external-loan-recovery-job',
        eventData: {
          recipientMembershipIds: recipients,
          title: details.type === 'defaulted' ? 'External member loan defaulted' : details.type === 'repayment_escalation' ? 'External loan repayment needs escalation' : 'External loan repayment overdue',
          message: details.type === 'defaulted'
            ? `An external loan allocation has defaulted. KES ${amount.toLocaleString()} remains overdue.`
            : details.type === 'repayment_escalation'
              ? `An external loan installment is ${details.daysOverdue} days overdue. KES ${amount.toLocaleString()} remains unpaid. Leadership review is required.`
            : `An external loan installment is overdue by KES ${amount.toLocaleString()}. Please review the repayment schedule.`,
          amount,
          membershipId: String(record.membershipId),
          entityType: 'MemberDisbursement',
          entityId: String(record._id),
          externalLoanId: String(record.externalLoanId),
          alertKey,
          alertType: details.type,
          actionUrl: `/workspace/${record.chamaId}/loans`,
          actionText: 'Review loan',
        },
      });
    }
    await completeAlert(record._id, alertKey);
    return true;
  } catch (error) {
    await releaseAlert(record._id, alertKey);
    console.error(`[external-loan-alerts] repayment alert ${record._id} failed:`, error.message);
    return false;
  }
}

async function sendInspectionAlert(record, alertKey, nextCheckAt) {
  const claimed = await claimAlert(record._id, alertKey, 'item_inspection_due');
  if (!claimed) return false;
  try {
    const recipients = await alertRecipients(record);
    if (recipients.length) {
      await notificationService.sendBulkNotification({
        chamaId: record.chamaId,
        recipientMembershipIds: recipients,
        notificationType: 'EXTERNAL_LOAN_ITEM_INSPECTION_DUE',
        title: 'External loan item inspection overdue',
        message: `${record.itemDetails?.itemName || 'A loaned item'} needs a physical custody check. The check was due ${new Date(nextCheckAt).toLocaleDateString()}.`,
        metadata: {
          alertKey,
          alertType: 'item_inspection_due',
          externalLoanId: String(record.externalLoanId),
          memberDisbursementId: String(record._id),
          membershipId: String(record.membershipId),
          nextCheckAt,
        },
        relatedEntityType: 'MemberDisbursement',
        relatedEntityId: record._id,
        actionUrl: `/workspace/${record.chamaId}/loans`,
        actionText: 'Review item custody',
        priority: 'high',
        requiresAction: true,
      });
    }
    await completeAlert(record._id, alertKey);
    return true;
  } catch (error) {
    await releaseAlert(record._id, alertKey);
    console.error(`[external-loan-alerts] inspection alert ${record._id} failed:`, error.message);
    return false;
  }
}

export async function sweepExternalLoanAlerts({ now = new Date() } = {}) {
  const enabledChamas = await enabledChamaIdSet('loans');
  if (!enabledChamas.size) return { repaymentAlerts: 0, escalationAlerts: 0, defaultAlerts: 0, inspectionAlerts: 0 };

  const recordCursor = MemberDisbursement.find({
    chamaId: { $in: [...enabledChamas] },
    status: { $in: ['disbursed', 'defaulted'] },
  }).lean().cursor({ batchSize: 100 });
  const policies = new Map();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const counts = { repaymentAlerts: 0, escalationAlerts: 0, defaultAlerts: 0, inspectionAlerts: 0 };

  for await (const record of recordCursor) {
    const unpaid = (record.repaymentSchedule || []).filter((installment) =>
      Number(installment.amountPaid || 0) < Number(installment.amountDue || 0)
      && new Date(installment.dueDate) < today,
    );
    if (unpaid.length) {
      const oldestDue = unpaid.reduce((oldest, installment) => new Date(installment.dueDate) < new Date(oldest.dueDate) ? installment : oldest);
      const dueKey = new Date(oldestDue.dueDate).toISOString().slice(0, 10);
      const alertKey = `external-loan-overdue:${record._id}:${dueKey}`;
      const unpaidAmount = unpaid.reduce((sum, installment) => sum + Number(installment.amountDue) - Number(installment.amountPaid || 0), 0);
      const sent = await sendRepaymentAlert(record, alertKey, {
        type: 'repayment_overdue',
        amount: unpaidAmount,
      });
      if (sent) counts.repaymentAlerts += 1;
      let policy = policies.get(String(record.chamaId));
      if (!policy) {
        policy = await ExternalLoanPolicy.findOne({ chamaId: record.chamaId }).select('physicalInventoryCheckIntervalDays delinquencyAlertThresholdDays').lean();
        policies.set(String(record.chamaId), policy || {});
      }
      const daysOverdue = Math.max(0, Math.floor((today - new Date(oldestDue.dueDate)) / DAY_MS));
      const thresholdDays = Math.max(1, Number(policy?.delinquencyAlertThresholdDays || 30));
      if (daysOverdue >= thresholdDays && await sendRepaymentAlert(record, `external-loan-escalation:${record._id}:${dueKey}:${thresholdDays}`, { type: 'repayment_escalation', amount: unpaidAmount, daysOverdue })) {
        counts.escalationAlerts += 1;
      }
    }

    if (record.status === 'defaulted' && Number(record.repaymentObligation?.total || 0) > (record.repayments || []).reduce((sum, repayment) => sum + Number(repayment.amount || 0), 0)) {
      const outstanding = Math.max(0, Number(record.repaymentObligation.total) - (record.repayments || []).reduce((sum, repayment) => sum + Number(repayment.amount || 0), 0));
      if (await sendRepaymentAlert(record, `external-loan-default:${record._id}`, { type: 'defaulted', amount: outstanding })) counts.defaultAlerts += 1;
    }

    if (record.disbursementType !== 'item') continue;
    let policy = policies.get(String(record.chamaId));
    if (!policy) {
      policy = await ExternalLoanPolicy.findOne({ chamaId: record.chamaId }).select('physicalInventoryCheckIntervalDays delinquencyAlertThresholdDays').lean();
      policies.set(String(record.chamaId), policy || {});
    }
    const intervalDays = Math.max(1, Number(policy?.physicalInventoryCheckIntervalDays || 90));
    const inspectionBase = record.inventoryControl?.lastCheckedAt || record.disbursedAt || record.createdAt;
    if (!inspectionBase) continue;
    const nextCheckAt = new Date(new Date(inspectionBase).getTime() + intervalDays * DAY_MS);
    if (nextCheckAt > now) continue;
    const inspectionKey = `external-loan-inspection:${record._id}:${new Date(inspectionBase).toISOString()}:${intervalDays}`;
    if (await sendInspectionAlert(record, inspectionKey, nextCheckAt)) counts.inspectionAlerts += 1;
  }
  return counts;
}
