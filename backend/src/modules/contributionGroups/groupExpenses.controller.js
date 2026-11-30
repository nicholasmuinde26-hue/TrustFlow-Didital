import mongoose from 'mongoose';
import ContributionGroupExpense from '../../models/ContributionGroupExpense.js';
import ContributionGroup from '../../models/ContributionGroup.js';
import ContributionPayment from '../../models/ContributionPayment.js';
import AppError from '../../utils/AppError.js';
import { createAuditLog } from '../../services/audit.service.js';
import { assertDocumentDataUri, cleanUrl } from '../../utils/imageData.js';

const toNumber = (value) => {
  if (value === null || value === undefined) return 0;
  const n = Number(value.toString());
  return Number.isFinite(n) ? n : 0;
};

// GET /api/v1/contribution-groups/:groupId/expenses
// Any active member can read the transparency feed.
export const listGroupExpenses = async (req, res, next) => {
  try {
    const groupId = req.params.groupId || req.params.id;
    const expenses = await ContributionGroupExpense.find({
      contribution_group_id: groupId,
      status: { $ne: 'voided' }
    })
      .populate('recorded_by', 'name')
      .populate('approved_by', 'name')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.status(200).json({ success: true, data: expenses });
  } catch (error) {
    next(error);
  }
};

// POST /api/v1/contribution-groups/:groupId/expenses
// Organizers/co-organizers log group spending with an optional receipt reference.
export const createGroupExpense = async (req, res, next) => {
  try {
    const groupId = req.params.groupId || req.params.id;
    const { title, description, amount, category, receipt_url, receipt_name, receiptName } = req.body || {};

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) throw new AppError('Expense title is required', 400);
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      throw new AppError('Amount must be greater than zero', 400);
    }

    const group = await ContributionGroup.findById(groupId).select('currency').lean();

    // Receipts may be an https URL (web uploads) or an inline data URI
    // (mobile document picker — same convention as burial case evidence).
    let cleanReceiptUrl = null;
    if (receipt_url) {
      const raw = String(receipt_url).trim();
      cleanReceiptUrl = raw.startsWith('data:')
        ? assertDocumentDataUri(raw, { label: 'Receipt' })
        : cleanUrl(raw, 2000) || null;
    }

    const expense = await ContributionGroupExpense.create({
      contribution_group_id: groupId,
      title: cleanTitle.slice(0, 200),
      description: String(description || '').trim().slice(0, 1000),
      amount: numericAmount,
      currency: group?.currency || 'KES',
      category: String(category || 'General').trim().slice(0, 80),
      receipt_url: cleanReceiptUrl,
      receipt_name: (receipt_name || receiptName) ? String(receipt_name || receiptName).trim().slice(0, 255) : null,
      recorded_by: req.user._id
    });

    await createAuditLog({
      actorUserId: req.user._id,
      scopeType: 'CONTRIBUTION_GROUP',
      contributionGroupId: groupId,
      action: 'GROUP_EXPENSE_LOGGED',
      resourceType: 'ContributionGroupExpense',
      resourceId: expense._id,
      after: {
        title: expense.title,
        amount: numericAmount,
        category: expense.category
      }
    }).catch((err) => console.warn('[group-expenses] audit log failed:', err.message));

    const populated = await ContributionGroupExpense.findById(expense._id)
      .populate('recorded_by', 'name')
      .lean();

    res.status(201).json({ success: true, data: populated });
  } catch (error) {
    next(error);
  }
};

// GET /api/v1/contribution-groups/:groupId/transactions
// Completed member payments — the group's real money-in feed.
export const listGroupTransactions = async (req, res, next) => {
  try {
    const groupId = req.params.groupId || req.params.id;
    const payments = await ContributionPayment.find({
      owner_type: 'ContributionGroup',
      owner_id: groupId,
      status: 'completed'
    })
      .sort({ paid_at: -1, createdAt: -1 })
      .limit(200)
      .lean();

    res.status(200).json({ success: true, data: payments });
  } catch (error) {
    next(error);
  }
};

// GET /api/v1/contribution-groups/:groupId/finance-summary
// Lightweight totals for the transparency feed — real figures from completed
// member payments and logged expenses, no fabricated placeholders.
export const getGroupFinanceSummary = async (req, res, next) => {
  try {
    const groupId = req.params.groupId || req.params.id;
    const ownerObjectId = new mongoose.Types.ObjectId(groupId);

    const [raisedRows, expenseRows, payerRows] = await Promise.all([
      ContributionPayment.aggregate([
        {
          $match: {
            owner_type: 'ContributionGroup',
            owner_id: ownerObjectId,
            status: 'completed'
          }
        },
        { $group: { _id: null, total: { $sum: { $toDecimal: '$amount' } } } }
      ]),
      ContributionGroupExpense.aggregate([
        {
          $match: {
            contribution_group_id: ownerObjectId,
            status: { $ne: 'voided' }
          }
        },
        { $group: { _id: null, total: { $sum: { $toDecimal: '$amount' } } } }
      ]),
      ContributionPayment.aggregate([
        {
          $match: {
            owner_type: 'ContributionGroup',
            owner_id: ownerObjectId,
            status: 'completed'
          }
        },
        { $group: { _id: '$participant_id' } },
        { $count: 'count' }
      ])
    ]);

    const totalRaised = toNumber(raisedRows[0]?.total);
    const totalExpenses = toNumber(expenseRows[0]?.total);

    res.status(200).json({
      success: true,
      data: {
        cashIn: totalRaised,
        totalContributed: totalRaised,
        cashOut: totalExpenses,
        totalExpenses,
        paidCount: payerRows[0]?.count ?? 0
      }
    });
  } catch (error) {
    next(error);
  }
};
