import crypto from 'node:crypto';
import FinancialAccount from '../../models/FinancialAccount.js';
import FinancialTransaction from '../../models/FinancialTransaction.js';
import Journal from '../../models/Journal.js';
import LedgerEntry from '../../models/LedgerEntry.js';
import { financeAccountService } from '../finance/index.js';

const ACCOUNTS = {
  CASH: { code: 'CASH', name: 'Cash', type: 'asset', category: 'cash' },
  BANK: { code: 'BANK', name: 'Bank', type: 'asset', category: 'bank' },
  CLEARING: { code: 'MPESA_CLEARING', name: 'M-Pesa Clearing', type: 'asset', category: 'mpesa' },
  PAYABLE: { code: 'EXT_LOAN_PAYABLE', name: 'External Loan Payable', type: 'liability', category: 'payable' },
  MEMBER_RECEIVABLE: { code: 'EXT_MEMBER_REC', name: 'External Member Loans Receivable', type: 'asset', category: 'loan' },
  INVENTORY: { code: 'EXT_LOAN_INVENTORY', name: 'External Loan Inventory', type: 'asset', category: 'other' },
  INTEREST_INCOME: { code: 'EXT_LOAN_INT_INCOME', name: 'External Loan Interest Income', type: 'income', category: 'income' },
  INTEREST_EXPENSE: { code: 'EXT_LOAN_INT_EXPENSE', name: 'External Loan Interest Expense', type: 'expense', category: 'expense' },
};

const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const entryType = (account, increase) => (account.normal_balance === 'debit') === increase ? 'debit' : 'credit';
const cashAccountFor = (method) => method === 'cash' ? 'CASH' : method === 'bank_transfer' ? 'BANK' : 'CLEARING';

async function getAccount(code, chamaId, session) {
  const spec = ACCOUNTS[code];
  const opts = session ? { session } : {};
  let account = await FinancialAccount.findOne({ owner_type: 'Chama', owner_id: chamaId, account_code: spec.code }, null, opts);
  if (account) return account;
  try {
    [account] = await FinancialAccount.create([{
      owner_type: 'Chama', owner_id: chamaId, name: spec.name, account_code: spec.code,
      account_type: spec.type, normal_balance: ['asset', 'expense'].includes(spec.type) ? 'debit' : 'credit',
      account_category: spec.category, current_balance: 0, status: 'active',
    }], opts);
  } catch (error) {
    if (error?.code !== 11000) throw error;
    account = await FinancialAccount.findOne({ owner_type: 'Chama', owner_id: chamaId, account_code: spec.code }, null, opts);
  }
  return account;
}

async function post({ chamaId, userId, type, sourceType, sourceId, amount, description, legs, session }) {
  const roundedAmount = round(amount);
  if (roundedAmount <= 0) return null;
  const debit = round(legs.filter((leg) => leg.entry_type === 'debit').reduce((sum, leg) => sum + leg.amount, 0));
  const credit = round(legs.filter((leg) => leg.entry_type === 'credit').reduce((sum, leg) => sum + leg.amount, 0));
  if (debit !== credit) throw new Error(`External loan journal is unbalanced (debit ${debit}, credit ${credit})`);
  const opts = session ? { session } : {};
  const transaction = await FinancialTransaction.create([{
    owner_type: 'Chama', owner_id: chamaId, transaction_type: type, amount: roundedAmount,
    currency: 'KES', source_type: sourceType, source_id: sourceId,
    reference: `EL-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
    status: 'posted', description, created_by: userId, posted_by: userId, posted_at: new Date(),
  }], opts).then((rows) => rows[0]);
  const journal = await Journal.create([{
    journalNumber: `ELJR-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    transaction: transaction._id, chama: chamaId, transactionType: type, amount: roundedAmount,
    currency: 'KES', narration: description, status: 'POSTED', totalDebit: debit, totalCredit: credit,
    provider: 'external_loan_engine',
  }], opts).then((rows) => rows[0]);
  const entries = await LedgerEntry.insertMany(legs.map((leg) => ({
    transaction_id: transaction._id, owner_type: 'Chama', owner_id: chamaId, account_id: leg.account._id,
    entry_type: leg.entry_type, amount: round(leg.amount), currency: 'KES', description: leg.description || description,
    status: 'posted', posted_at: new Date(), posted_by: userId,
  })), opts);
  await financeAccountService.applyEntries(entries, session);
  return { transaction, journal };
}

async function accountLeg(code, chamaId, session, increase, amount, description) {
  const account = await getAccount(code, chamaId, session);
  return { account, entry_type: entryType(account, increase), amount: round(amount), description };
}

export function allocateRepayment({ amount, principal, total, previousRepayments = [] }) {
  const interestTotal = Math.max(0, Number(total) - Number(principal));
  const legacyInterest = (row) => round(Number(row.amount) * interestTotal / Number(total));
  const paidInterest = round(previousRepayments.reduce((sum, row) => sum + Number(row.interestAmount ?? legacyInterest(row)), 0));
  const paidPrincipal = round(previousRepayments.reduce((sum, row) => sum + Number(row.principalAmount ?? (Number(row.amount) - legacyInterest(row))), 0));
  const remainingInterest = Math.max(0, round(interestTotal - paidInterest));
  const remainingPrincipal = Math.max(0, round(Number(principal) - paidPrincipal));
  if (round(previousRepayments.reduce((sum, row) => sum + Number(row.amount), 0) + Number(amount)) >= Number(total) - 0.01) {
    return { principal: remainingPrincipal, interest: remainingInterest };
  }
  const interest = Math.min(remainingInterest, round(Number(amount) * interestTotal / Number(total)));
  return { principal: round(Number(amount) - interest), interest };
}

export async function postChamaReceipt({ request, userId, session }) {
  const amount = Number(request.disbursement.amount);
  const itemAmount = round((request.items || []).reduce((sum, item) => sum + Number(item.totalCost || Number(item.unitCost || 0) * Number(item.quantity || 0)), 0));
  const cashAmount = round(request.purpose === 'items' ? 0 : request.purpose === 'cash' ? amount : Number(request.cashAmount ?? (amount - itemAmount)));
  if (round(cashAmount + itemAmount) !== round(amount)) throw new Error('External loan cash and item components do not match the received amount');
  const legs = [];
  if (cashAmount > 0) legs.push(await accountLeg(cashAccountFor(request.disbursement.cashMethod || request.disbursement.method), request.chamaId, session, true, cashAmount, 'Cash funding received from VeriCircle'));
  if (itemAmount > 0) legs.push(await accountLeg('INVENTORY', request.chamaId, session, true, itemAmount, 'Inventory received from VeriCircle'));
  legs.push(await accountLeg('PAYABLE', request.chamaId, session, true, amount, 'External loan principal payable'));
  return post({ chamaId: request.chamaId, userId, type: 'external_loan_receipt', sourceType: 'ExternalLoanRequest', sourceId: request._id, amount, description: `VeriCircle funding received — ${request._id}`, legs, session });
}

export async function postChamaRepayment({ request, repayment, userId, session }) {
  const amount = Number(repayment.amount);
  const split = { principal: Number(repayment.principalAmount), interest: Number(repayment.interestAmount) };
  const legs = [
    await accountLeg('PAYABLE', request.chamaId, session, false, split.principal, 'External loan principal repaid'),
    await accountLeg('INTEREST_EXPENSE', request.chamaId, session, true, split.interest, 'External loan interest expense'),
    await accountLeg(cashAccountFor(repayment.method), request.chamaId, session, false, amount, 'Repayment sent to VeriCircle'),
  ].filter((leg) => leg.amount > 0);
  return post({ chamaId: request.chamaId, userId, type: 'external_loan_repayment', sourceType: 'ExternalLoanRepayment', sourceId: repayment._id, amount, description: `Repayment to VeriCircle — ${request._id}`, legs, session });
}

export async function postMemberHandover({ record, userId, session }) {
  const amount = Number(record.repaymentObligation.principal);
  const isItem = record.disbursementType === 'item';
  const [receivable, credit] = await Promise.all([
    accountLeg('MEMBER_RECEIVABLE', record.chamaId, session, true, amount, 'Member external loan issued'),
    accountLeg(isItem ? 'INVENTORY' : cashAccountFor(record.disbursementMethod), record.chamaId, session, false, amount, isItem ? 'Inventory handed to member' : 'Cash handed to member'),
  ]);
  return post({ chamaId: record.chamaId, userId, type: 'external_member_disbursement', sourceType: 'MemberDisbursement', sourceId: record._id, amount, description: `Member external loan handover — ${record._id}`, legs: [receivable, credit], session });
}

export async function postMemberRepayment({ record, repayment, userId, session }) {
  const amount = Number(repayment.amount);
  const split = { principal: Number(repayment.principalAmount), interest: Number(repayment.interestAmount) };
  const legs = [
    await accountLeg(repayment.source === 'manual' ? cashAccountFor(repayment.method) : 'CLEARING', record.chamaId, session, true, amount, 'Member external loan repayment received'),
    await accountLeg('MEMBER_RECEIVABLE', record.chamaId, session, false, split.principal, 'Member loan principal repaid'),
    await accountLeg('INTEREST_INCOME', record.chamaId, session, true, split.interest, 'Member external loan interest earned'),
  ].filter((leg) => leg.amount > 0);
  return post({ chamaId: record.chamaId, userId, type: 'external_member_repayment', sourceType: 'MemberDisbursementRepayment', sourceId: repayment._id, amount, description: `Member external loan repayment — ${record._id}`, legs, session });
}

export async function postContributionOffsetRepayment({ record, repayment, contributionPayment, userId, session }) {
  const transactionId = contributionPayment?.financial_transaction_id;
  if (!transactionId) throw new Error('Contribution offset requires the settled contribution ledger transaction');
  const opts = session ? { session } : {};
  const creditEntry = await LedgerEntry.findOne({ transaction_id: transactionId, owner_type: 'Chama', owner_id: record.chamaId, entry_type: 'credit', status: 'posted' }, null, opts).select('account_id').lean();
  if (!creditEntry?.account_id) throw new Error('Could not resolve the contribution account for the offset journal');
  const contributionAccount = await FinancialAccount.findById(creditEntry.account_id, null, opts);
  if (!contributionAccount) throw new Error('The contribution account for this offset no longer exists');
  const amount = Number(repayment.amount);
  const legs = [
    { account: contributionAccount, entry_type: entryType(contributionAccount, false), amount: round(amount), description: 'Contribution surplus applied to member external loan' },
    await accountLeg('MEMBER_RECEIVABLE', record.chamaId, session, false, repayment.principalAmount, 'Member loan principal repaid from contribution surplus'),
    await accountLeg('INTEREST_INCOME', record.chamaId, session, true, repayment.interestAmount, 'Member external loan interest earned'),
  ].filter((leg) => leg.amount > 0);
  return post({ chamaId: record.chamaId, userId, type: 'external_member_contribution_offset', sourceType: 'ContributionPayment', sourceId: contributionPayment._id, amount, description: `Contribution surplus offset — external member loan ${record._id}`, legs, session });
}
