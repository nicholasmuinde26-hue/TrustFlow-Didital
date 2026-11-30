/**
 * PERSONAL SPACE — logic regression tests
 * Run: node src/tests/personal.logic.test.js
 *
 * Covers the invariants that don't need a database: enum integrity across
 * models, category filtering, and the debt repayment direction rule.
 */
import assert from 'node:assert/strict';
import PersonalEntry, { PERSONAL_ENTRY_TYPES, PERSONAL_ENTRY_SOURCES, PERSONAL_ENTRY_CATEGORIES } from '../models/PersonalEntry.js';
import PersonalGoal, { PERSONAL_GOAL_TYPES } from '../models/PersonalGoal.js';
import PersonalObligation, { OBLIGATION_CATEGORIES, OBLIGATION_STATUSES } from '../models/PersonalObligation.js';
import PersonalBudget, { BUDGET_PERIODS } from '../models/PersonalBudget.js';
import PersonalDebt, { DEBT_DIRECTIONS, DEBT_STATUSES } from '../models/PersonalDebt.js';
import PersonalSpace from '../models/PersonalSpace.js';

let passed = 0;
const check = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exitCode = 1; }
};

const schemaEnum = (model, path) => {
  const schema = model.schema;
  const found = schema.path(path);
  assert.ok(found, `path ${path} exists on ${model.modelName}`);
  return found.enumValues || found.options?.enum || [];
};

console.log('Personal Space logic tests\n');

// ---- Entry enums -------------------------------------------------------
await check('entry types are income/expense only', () => {
  assert.deepEqual([...PERSONAL_ENTRY_TYPES].sort(), ['expense', 'income']);
});
await check('entry sources cover cash/mpesa/bank/card/other', () => {
  assert.deepEqual([...PERSONAL_ENTRY_SOURCES].sort(), ['bank', 'card', 'cash', 'mpesa', 'other']);
});
await check('schema entryType enum matches exported constant', () => {
  const vals = schemaEnum(PersonalEntry, 'entryType');
  for (const t of PERSONAL_ENTRY_TYPES) assert.ok(vals.includes(t), `${t} in schema`);
});
await check('schema source enum matches exported constant', () => {
  const vals = schemaEnum(PersonalEntry, 'source');
  for (const s of PERSONAL_ENTRY_SOURCES) assert.ok(vals.includes(s), `${s} in schema`);
});
await check('every exported category is a valid schema enum value', () => {
  const vals = schemaEnum(PersonalEntry, 'category');
  for (const c of PERSONAL_ENTRY_CATEGORIES) assert.ok(vals.includes(c), `${c} in schema`);
});
await check('income and expense share the same category vocabulary', () => {
  // Single enum — service routes income-only categories at write time.
  assert.ok(PERSONAL_ENTRY_CATEGORIES.includes('salary'));
  assert.ok(PERSONAL_ENTRY_CATEGORIES.includes('food'));
});

// ---- Goal enums --------------------------------------------------------
await check('goal types include the onboarding set', () => {
  for (const t of ['emergency_fund', 'school_fees', 'rent', 'business_capital', 'land', 'general', 'custom']) {
    assert.ok(PERSONAL_GOAL_TYPES.includes(t), `${t}`);
  }
});
await check('goal status lifecycle is active/completed/paused/cancelled', () => {
  const vals = schemaEnum(PersonalGoal, 'status');
  for (const s of ['active', 'completed', 'paused', 'cancelled']) assert.ok(vals.includes(s), s);
});
await check('goal progress fields exist and are non-negative', () => {
  const g = new PersonalGoal({ userId: '000000000000000000000001', spaceId: '000000000000000000000002', name: 'Test', targetAmount: 1000 });
  assert.equal(Number(g.savedAmount.toString()), 0);
  assert.equal(g.status, 'active');
});

// ---- Obligation enums --------------------------------------------------
await check('obligation statuses cover the lifecycle', () => {
  const vals = schemaEnum(PersonalObligation, 'status');
  for (const s of OBLIGATION_STATUSES) assert.ok(vals.includes(s), s);
});
await check('recurring options are none/weekly/monthly/yearly', () => {
  const vals = schemaEnum(PersonalObligation, 'recurring');
  for (const r of ['none', 'weekly', 'monthly', 'yearly']) assert.ok(vals.includes(r), r);
});

// ---- Budget ------------------------------------------------------------
await check('budget periods are weekly/monthly only', () => {
  assert.deepEqual([...BUDGET_PERIODS].sort(), ['monthly', 'weekly']);
});
await check('budget category enum excludes savings & other_income', () => {
  const vals = schemaEnum(PersonalBudget, 'category');
  assert.ok(!vals.includes('savings'), 'savings not a budget category');
  assert.ok(!vals.includes('other_income'), 'income not a budget category');
  assert.ok(vals.includes('food'), 'expense categories present');
});

// ---- Debt --------------------------------------------------------------
await check('debt directions are borrowed/lent only', () => {
  assert.deepEqual([...DEBT_DIRECTIONS].sort(), ['borrowed', 'lent']);
});
await check('debt starts with outstanding == principal', async () => {
  const d = new PersonalDebt({
    userId: '000000000000000000000001', spaceId: '000000000000000000000002',
    direction: 'borrowed', counterparty: 'Jane', principal: 5000,
  });
  await d.validate();
  assert.equal(Number(d.outstanding.toString()), 5000);
  assert.equal(d.status, 'active');
});
await check('debt repayment direction rule (service logic mirror)', () => {
  // borrowed: user repays via EXPENSE; lent: counterparty repays → user records INCOME
  const isRepayment = (direction, entryType) =>
    direction === 'borrowed' ? entryType === 'expense' : entryType === 'income';
  assert.equal(isRepayment('borrowed', 'expense'), true);
  assert.equal(isRepayment('borrowed', 'income'), false);
  assert.equal(isRepayment('lent', 'income'), true);
  assert.equal(isRepayment('lent', 'expense'), false);
});

// ---- Space -------------------------------------------------------------
await check('PersonalSpace userId is unique (one space per user)', () => {
  const idx = PersonalSpace.schema.indexes().find(([, opts]) => opts?.unique);
  assert.ok(idx, 'unique index exists');
  assert.deepEqual(idx[0], { userId: 1 });
});
await check('space status lifecycle is active/suspended/closed', () => {
  const vals = schemaEnum(PersonalSpace, 'status');
  for (const s of ['active', 'suspended', 'closed']) assert.ok(vals.includes(s), s);
});
await check('space settings have currency + timezone defaults', () => {
  const s = new PersonalSpace({ userId: '000000000000000000000001' });
  assert.equal(s.settings.currency, 'KES');
  assert.ok(s.settings.timezone);
});

// ---- Tenant isolation shape ---------------------------------------------
await check('every personal model carries userId + spaceId', () => {
  for (const m of [PersonalEntry, PersonalGoal, PersonalObligation, PersonalBudget, PersonalDebt]) {
    assert.ok(m.schema.path('userId'), `${m.modelName}.userId`);
    assert.ok(m.schema.path('spaceId'), `${m.modelName}.spaceId`);
  }
});

console.log(`\n${passed} checks passed${process.exitCode ? ' (with failures)' : ''}`);
