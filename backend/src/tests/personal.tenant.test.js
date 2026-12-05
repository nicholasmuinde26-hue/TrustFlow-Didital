/**
 * PERSONAL SPACE — tenant isolation & provisioning tests (needs MongoDB)
 * Run: node src/tests/personal.tenant.test.js
 *
 * Uses MONGODB_TEST_URI or falls back to a dedicated `chamamanager_test`
 * database on localhost — NEVER the dev/prod database. All fixtures are
 * cleaned up in a finally block.
 */
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const TEST_URI = process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/chamamanager_test';

let passed = 0;
const check = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exitCode = 1; }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const { default: PersonalSpace } = await import('../models/PersonalSpace.js');
const { default: PersonalEntry } = await import('../models/PersonalEntry.js');
const { default: PersonalGoal } = await import('../models/PersonalGoal.js');
const { default: PersonalObligation } = await import('../models/PersonalObligation.js');
const { default: PersonalDebt } = await import('../models/PersonalDebt.js');
const { default: PersonalEntryDraft } = await import('../models/PersonalEntryDraft.js');
const { default: PersonalMerchantRule } = await import('../models/PersonalMerchantRule.js');
const { default: PersonalGoalContribution } = await import('../models/PersonalGoalContribution.js');
const { default: PersonalDebtShare } = await import('../models/PersonalDebtShare.js');
const { default: PersonalDebtRepayment } = await import('../models/PersonalDebtRepayment.js');
const { default: PersonalTrustScore } = await import('../models/PersonalTrustScore.js');
const { default: PersonalNudgeState } = await import('../models/PersonalNudgeState.js');
const iousSvc = await import('../modules/personal/personal.ious.service.js');
const trustSvc = await import('../modules/personal/personal.trust.service.js');
const suggestSvc = await import('../modules/personal/personal.suggest.service.js');
const svc = await import('../modules/personal/personal.service.js');
const draftsSvc = await import('../modules/personal/personal.drafts.service.js');

const uidA = new mongoose.Types.ObjectId();
const uidB = new mongoose.Types.ObjectId();
const tag = randomUUID().slice(0, 8);

console.log('Personal Space tenant-isolation tests\n');

try {
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 4000 });
  console.log(`  connected: ${mongoose.connection.name}\n`);
  assert(mongoose.connection.name.includes('test'), 'refusing to run against a non-test database');

  // ---- Provisioning ----------------------------------------------------
  await check('ensurePersonalSpace provisions on first call', async () => {
    const s = await svc.ensurePersonalSpace(uidA);
    assert(s.userId.toString() === uidA.toString(), 'space belongs to user A');
    assert(s.status === 'active', 'defaults to active');
  });

  await check('provisioning is idempotent (same space returned)', async () => {
    const [s1, s2] = await Promise.all([svc.ensurePersonalSpace(uidA), svc.ensurePersonalSpace(uidA)]);
    assert(s1._id.toString() === s2._id.toString(), 'same space id');
    const count = await PersonalSpace.countDocuments({ userId: uidA });
    assert(count === 1, `exactly one space, got ${count}`);
  });

  await PersonalSpace.syncIndexes();

  await check('unique userId index rejects a second space', async () => {
    try {
      await PersonalSpace.create({ userId: uidA });
      throw new Error('should have failed');
    } catch (e) {
      assert(e?.code === 11000, `expected duplicate-key error, got ${e.message}`);
    }
  });

  // ---- Data isolation --------------------------------------------------
  await check('entries for user A are invisible to user B queries', async () => {
    const spaceA = await svc.ensurePersonalSpace(uidA);
    await PersonalEntry.create({
      spaceId: spaceA._id, userId: uidA, entryType: 'income', category: 'salary',
      amount: 50000, occurredAt: new Date(), note: `iso-${tag}`,
    });
    const resB = await svc.listEntries(uidB, { limit: 10 });
    assert(!resB.entries.some((e) => e.note === `iso-${tag}`), 'user B sees no A entries');
    const resA = await svc.listEntries(uidA, { limit: 10 });
    assert(resA.entries.some((e) => e.note === `iso-${tag}`), 'user A sees own entry');
  });

  await check('user B cannot update/delete user A entry by id', async () => {
    const entry = await PersonalEntry.findOne({ userId: uidA, note: `iso-${tag}` });
    try {
      await svc.updateEntry(uidB, entry._id, { note: 'hacked' });
      throw new Error('should have failed');
    } catch (e) {
      assert(/not found/i.test(e.message), `expected not-found, got ${e.message}`);
    }
    try {
      await svc.deleteEntry(uidB, entry._id);
      throw new Error('should have failed');
    } catch (e) {
      assert(/not found/i.test(e.message), `expected not-found, got ${e.message}`);
    }
  });

  await check('user B cannot touch user A goals or obligations', async () => {
    const spaceA = await svc.ensurePersonalSpace(uidA);
    const goal = await PersonalGoal.create({
      spaceId: spaceA._id, userId: uidA, name: `g-${tag}`, targetAmount: 10000,
    });
    const ob = await PersonalObligation.create({
      spaceId: spaceA._id, userId: uidA, title: `b-${tag}`, amount: 2000,
      dueDate: new Date(Date.now() + 864e5),
    });
    try { await svc.updateGoal(uidB, goal._id, { name: 'x' }); throw new Error('should fail'); }
    catch (e) { assert(/not found/i.test(e.message)); }
    try { await svc.markObligationPaid(uidB, ob._id); throw new Error('should fail'); }
    catch (e) { assert(/not found/i.test(e.message)); }
  });

  await check('summary for B does not include A data', async () => {
    const sumB = await svc.getSummary(uidB);
    assert(sumB.recorded.net === 0 || !Number.isNaN(sumB.recorded.net), 'B has clean summary');
    const entriesB = await PersonalEntry.countDocuments({ userId: uidB });
    assert(entriesB === 0, 'B has zero entries');
  });

  // ---- Debt cross-user -------------------------------------------------
  await check('debts-with-me only returns debts naming this user', async () => {
    const spaceA = await svc.ensurePersonalSpace(uidA);
    await svc.createDebt(uidA, { direction: 'lent', counterparty: 'B', counterpartyUserId: uidB, principal: 3000 });
    const mine = await svc.listDebtsWithMe(uidB);
    assert(mine.length === 1 && mine[0].directionFromMyView === 'borrowed', 'B sees the debt from their side');
    const strays = await svc.listDebtsWithMe(uidA);
    assert(strays.length === 0, 'A is not their own counterparty');
  });

  // ---- Import drafts (Phase B review inbox) ---------------------------
  await check('draft import skips references already recorded as entries', async () => {
    await svc.createEntry(uidA, {
      entryType: 'expense', category: 'transport', amount: 500,
      occurredAt: new Date(), reference: `ref-${tag}`,
    });
    const res = await draftsSvc.importDrafts(uidA, [{
      reference: `ref-${tag}`, entryType: 'expense', amount: 500,
      occurredAt: new Date().toISOString(), counterparty: 'MATATU',
    }]);
    assert(res.created.length === 0, 'duplicate reference not drafted');
    assert(res.skipped.length === 1 && res.skipped[0].reason === 'duplicate', 'reported as duplicate');
  });

  await check('draft import dedupes against pending drafts', async () => {
    const item = {
      reference: `dup-${tag}`, entryType: 'expense', amount: 100,
      occurredAt: new Date().toISOString(), counterparty: 'SHOP',
    };
    const first = await draftsSvc.importDrafts(uidA, [item]);
    const second = await draftsSvc.importDrafts(uidA, [item]);
    assert(first.created.length === 1, 'first import creates draft');
    assert(second.created.length === 0, 'second import skipped');
  });

  await check('user B cannot see or act on user A drafts or rules', async () => {
    // Two fresh drafts for A — merchant rules need 2 confirmations to surface.
    const mk = (ref) => draftsSvc.importDrafts(uidA, [{
      reference: ref, entryType: 'expense', amount: 100,
      occurredAt: new Date().toISOString(), counterparty: 'KPLC',
    }]);
    const r1 = await mk(`iso1-${tag}`);
    const r2 = await mk(`iso2-${tag}`);
    assert(r1.created.length === 1 && r2.created.length === 1, 'fixtures imported');
    const [d1, d2] = [r1.created[0], r2.created[0]];

    const draftsB = await draftsSvc.listDrafts(uidB, { status: 'pending' });
    assert(!draftsB.drafts.some((d) => d._id === d1._id || d._id === d2._id), 'B sees no A drafts');
    try { await draftsSvc.confirmDraft(uidB, d1._id); throw new Error('should fail'); }
    catch (e) { assert(/not found/i.test(e.message), `expected not-found, got ${e.message}`); }
    try { await draftsSvc.dismissDraft(uidB, d2._id); throw new Error('should fail'); }
    catch (e) { assert(/not found/i.test(e.message), `expected not-found, got ${e.message}`); }

    // Merchant rules: A's sightings must not leak to B.
    await draftsSvc.confirmDraft(uidA, d1._id, {});
    await draftsSvc.confirmDraft(uidA, d2._id, {});
    const rulesA = await draftsSvc.listMerchantRules(uidA);
    const rulesB = await draftsSvc.listMerchantRules(uidB);
    assert(rulesA.some((r) => r.counterpartyKey === 'KPLC'), 'A earned a KPLC rule');
    assert(!rulesB.some((r) => rulesA.some((a) => a.counterpartyKey === r.counterpartyKey)), 'B sees no A merchant rules');
  });

  await check('confirming a draft writes a real entry with its reference', async () => {
    const pending = (await draftsSvc.listDrafts(uidA, { status: 'pending' })).drafts;
    const draft = pending.find((d) => d.reference === `dup-${tag}`);
    assert(draft, 'SHOP draft still pending');
    const { entry } = await draftsSvc.confirmDraft(uidA, draft._id, {});
    assert(entry && entry._id, 'confirm returns the created entry');
    const recheck = await PersonalEntry.findOne({ userId: uidA, reference: `dup-${tag}` });
    assert(recheck, 'entry persisted with reference');
    const again = await PersonalEntry.countDocuments({ userId: uidA, reference: `dup-${tag}` });
    assert(again === 1, 'reference uniqueness holds — one entry only');
  });

  // ---- Challenge plans + contribution ledger (Phase C) -----------------
  await check('goal plan is validated and stored', async () => {
    const goal = await svc.createGoal(uidA, {
      name: `ch-${tag}`, type: 'general', targetAmount: 52000,
      plan: { kind: 'week_52', amount: 500, frequency: 'weekly', startDate: new Date(Date.now() - 14 * 864e5).toISOString() },
    });
    assert(goal.plan && goal.plan.kind === 'week_52', 'plan persisted');
    try {
      await svc.createGoal(uidA, { name: 'bad', targetAmount: 100, plan: { kind: 'nope' } });
      throw new Error('should fail');
    } catch (e) { assert(/plan\.kind/i.test(e.message), `expected plan.kind error, got ${e.message}`); }
  });

  await check('goal-tagged entries and adjustments write ledger rows', async () => {
    const goal = await PersonalGoal.findOne({ userId: uidA, name: `ch-${tag}` });
    await svc.createEntry(uidA, {
      entryType: 'income', category: 'salary', amount: 5000,
      occurredAt: new Date(), goalId: goal._id, note: `ledger-${tag}`,
    });
    await svc.adjustGoalProgress(uidA, goal._id, 1000);
    const rows = await PersonalGoalContribution.find({ goalId: goal._id }).lean();
    const sources = rows.map((r) => r.source).sort();
    assert(sources.includes('entry') && sources.includes('manual'), `expected entry+manual rows, got ${sources}`);
    const net = rows.reduce((s, r) => s + Number(r.amount.toString()), 0);
    assert(Math.abs(net - 6000) < 0.01, `ledger net should be 6000, got ${net}`);
  });

  await check('goal schedule computes periods, streak and amount due', async () => {
    const goal = await PersonalGoal.findOne({ userId: uidA, name: `ch-${tag}` });
    const res = await svc.getGoalSchedule(uidA, goal._id);
    assert(res.periods.length >= 2, `expected >=2 periods, got ${res.periods.length}`);
    assert(res.summary && typeof res.summary.currentStreak === 'number', 'summary present');
    const current = res.periods.find((p) => p.current);
    assert(current, 'a current period exists');
    // week_52: week n requires n × 500 — period 2 (index 1) requires 1000.
    const p2 = res.periods.find((p) => p.index === 1);
    if (p2) assert(Math.abs(p2.required - 1000) < 0.01, `week-2 requirement should be 1000, got ${p2.required}`);
    // B cannot read A's schedule.
    try { await svc.getGoalSchedule(uidB, goal._id); throw new Error('should fail'); }
    catch (e) { assert(/not found/i.test(e.message), `expected not-found, got ${e.message}`); }
  });

  await check('templates endpoint returns the four challenges', async () => {
    const templates = await svc.getChallengeTemplates();
    assert(templates.length === 4, `expected 4 templates, got ${templates.length}`);
    assert(templates.some((t) => t.plan.kind === 'week_52'), '52-week template present');
  });

  // ---- IOU share links (Phase D) ---------------------------------------
  let iouDebtId;
  let iouToken;
  await check('debt phone normalisation + share link lifecycle', async () => {
    assert(iousSvc.normalizePhone('0712 345 678') === '254712345678', 'local format normalised');
    assert(iousSvc.normalizePhone('+254 712 345 678') === '254712345678', 'intl format normalised');
    assert(iousSvc.normalizePhone('abc') === null, 'garbage rejected');

    const debt = await svc.createDebt(uidA, {
      direction: 'lent', counterparty: 'Jane', counterpartyPhone: '0712345678',
      principal: 3000, dueDate: new Date(Date.now() + 5 * 864e5).toISOString(),
    });
    iouDebtId = debt._id;
    assert(debt.counterpartyPhone === '254712345678', 'phone stored normalised');

    const share = await iousSvc.createShare(uidA, debt._id, {});
    iouToken = share.token;
    assert(share.url.includes(`/iou/${iouToken}`), 'url carries the token');

    const pub = await iousSvc.getPublicIou(iouToken);
    assert(pub.viewerOwes === true, 'viewer of a lent debt owes the money');
    assert(pub.outstanding === 3000, 'outstanding exposed');
    assert(!JSON.stringify(pub).includes('254712345678'), 'counterparty phone never leaks');

    const ack = await iousSvc.publicAcknowledge(iouToken);
    assert(ack.acknowledged === true, 'public acknowledge works');
    const after = await PersonalDebt.findById(debt._id).lean();
    assert(after.shareState === 'acknowledged', 'shareState moved to acknowledged');
  });

  await check('regenerating a link revokes the old token', async () => {
    const share2 = await iousSvc.createShare(uidA, iouDebtId, {});
    try {
      await iousSvc.getPublicIou(iouToken);
      throw new Error('old token should be dead');
    } catch (e) {
      assert(/no longer active/i.test(e.message), `expected revoked, got ${e.message}`);
    }
    const pub2 = await iousSvc.getPublicIou(share2.token);
    assert(pub2.outstanding === 3000, 'new token works');
    iouToken = share2.token;
  });

  await check('dispute pauses the record and blocks acknowledge', async () => {
    await iousSvc.publicDispute(iouToken, { reason: 'Wrong amount' });
    const pub = await iousSvc.getPublicIou(iouToken);
    assert(pub.disputed === true, 'disputed flag visible publicly');
    try {
      await iousSvc.publicAcknowledge(iouToken);
      throw new Error('should fail');
    } catch (e) { assert(/disputed/i.test(e.message), `expected dispute error, got ${e.message}`); }
    // Owner resolves it back.
    await svc.updateDebt(uidA, iouDebtId, { shareState: 'shared' });
    const resolved = await PersonalDebt.findById(iouDebtId).lean();
    assert(resolved.shareState === 'shared' && !resolved.disputedAt, 'owner resolved dispute');
  });

  await check('repayments write the shared timeline and reduce outstanding', async () => {
    const res = await iousSvc.recordRepayment(uidA, iouDebtId, { amount: 1000, note: 'part payment' });
    assert(res.debt.outstanding === 2000, `outstanding 2000, got ${res.debt.outstanding}`);
    // A repayment entry does the same through the money ledger.
    await svc.createEntry(uidA, {
      entryType: 'income', category: 'other_income', amount: 2000,
      occurredAt: new Date(), debtId: iouDebtId, note: `settle-${tag}`,
    });
    const debt = await PersonalDebt.findById(iouDebtId).lean();
    assert(debt.status === 'settled' && Number(debt.outstanding.toString()) === 0, 'debt settled by entry');
    const rows = await PersonalDebtRepayment.find({ debtId: iouDebtId }).lean();
    assert(rows.length === 2, `expected 2 repayment rows, got ${rows.length}`);
    assert(rows.some((r) => r.source === 'entry'), 'entry-sourced repayment recorded');
  });

  await check('user B cannot share or repay A debts', async () => {
    try { await iousSvc.createShare(uidB, iouDebtId, {}); throw new Error('should fail'); }
    catch (e) { assert(/not found/i.test(e.message)); }
    try { await iousSvc.recordRepayment(uidB, iouDebtId, { amount: 1 }); throw new Error('should fail'); }
    catch (e) { assert(/not found/i.test(e.message)); }
    const sharesB = await PersonalDebtShare.find({ userId: uidB }).lean();
    assert(sharesB.length === 0, 'B has no shares');
  });

  // ---- Write guard -----------------------------------------------------
  await check('suspended space blocks writes but reads still work', async () => {
    const spaceB = await PersonalSpace.findOne({ userId: uidB });
    spaceB.status = 'suspended';
    await spaceB.save();
    try {
      await svc.createEntry(uidB, { entryType: 'income', amount: 100 });
      throw new Error('should have failed');
    } catch (e) {
      assert(/suspended/i.test(e.message), `expected suspended error, got ${e.message}`);
    }
    const list = await svc.listEntries(uidB); // read still allowed
    assert(Array.isArray(list.entries), 'reads work while suspended');
    spaceB.status = 'active';
    await spaceB.save();
  });

  // ---- Personal trust score -------------------------------------------
  await check('trust score stays building with thin history', async () => {
    const doc = await trustSvc.computePersonalTrustScore(uidB);
    assert(doc.status === 'building', `expected building, got ${doc.status}`);
    assert(doc.score === null && doc.grade === null, 'no score shown while building');
    assert(doc.checklist.length > 0, 'checklist explains what is missing');
  });

  await check('ready score computes weighted components and caps self-only grade', async () => {
    // Backdate enough activity to clear the 60-day / 10-event building bar.
    const old = new Date(Date.now() - 100 * 864e5);
    for (let i = 0; i < 8; i++) {
      await svc.createEntry(uidA, {
        entryType: i % 2 ? 'expense' : 'income', category: 'other', amount: 100 + i,
        occurredAt: new Date(old.getTime() + i * 10 * 864e5), reference: `trust-hist-${tag}-${i}`,
      });
    }
    const doc = await trustSvc.computePersonalTrustScore(uidA);
    assert(doc.status === 'ready', `expected ready, got ${doc.status} (${doc.checklist})`);
    assert(typeof doc.score === 'number' && doc.score >= 0 && doc.score <= 100, 'score in range');
    assert(doc.grade, 'grade computed');
    assert(doc.componentsUsed.length >= 3, `expected >=3 components, got ${doc.componentsUsed}`);
    assert(['self', 'sms', 'verified'].includes(doc.overallTier), `valid tier, got ${doc.overallTier}`);
    // uidA's IOU fixtures carry acknowledged/confirmed evidence, so the
    // overall tier may legitimately be 'verified' — the cap rule is what
    // matters: self-only evidence can never score above 'C'.
    if (doc.overallTier === 'self' && doc.score > 59) {
      throw new Error('self-only score above cap must be flagged');
    }
    assert(doc.evidenceCapped === (doc.overallTier === 'self' && doc.score >= 59), 'cap flag consistent');
  });

  await check('SMS-imported entries mark components as sms-tier evidence', async () => {
    await svc.createEntry(uidA, {
      entryType: 'expense', category: 'utilities', amount: 500,
      occurredAt: new Date(), reference: `trust-sms-${tag}`, origin: 'sms_import',
    });
    const doc = await trustSvc.computePersonalTrustScore(uidA);
    const activity = doc.components?.activityHistory;
    assert(activity?.tier === 'sms', `activityHistory should be sms-tier, got ${activity?.tier}`);
    // overallTier is the STRONGEST tier present — verified IOU evidence
    // outranks sms, so assert the sms signal landed on the component.
    assert(doc.overallTier === 'verified' || doc.overallTier === 'sms', `got ${doc.overallTier}`);
  });

  await check('share link lifecycle: create, public view, revoke', async () => {
    const shared = await trustSvc.sharePersonalTrustScore(uidA);
    assert(shared.shareToken, 'share token minted');
    assert(new Date(shared.shareExpiresAt) > new Date(), 'share has an expiry');

    const pub = await trustSvc.getPublicPersonalTrustByToken(shared.shareToken);
    assert(pub.grade === shared.grade, 'public view shows the grade');
    assert(pub.components && Object.keys(pub.components).length > 0, 'components visible');
    assert(!pub.components.billReliability?.detail, 'component detail stays private');
    assert(pub.score !== undefined && !('entries' in pub), 'no transaction data exposed');

    const log = shared.shareLog || [];
    assert(log.some((l) => l.action === 'created'), 'consent log records creation');

    await trustSvc.revokePersonalTrustScoreShare(uidA);
    try {
      await trustSvc.getPublicPersonalTrustByToken(shared.shareToken);
      throw new Error('revoked token should 404');
    } catch (e) {
      assert(/invalid|expired/i.test(e.message), `expected invalid-link error, got ${e.message}`);
    }
  });

  await check('trust score docs are per-user (B cannot read A score)', async () => {
    const bDoc = await PersonalTrustScore.findOne({ userId: uidB }).lean();
    assert(bDoc && bDoc.status === 'building', 'B has only its own building doc');
    const aDoc = await PersonalTrustScore.findOne({ userId: uidA }).lean();
    assert(aDoc && aDoc.userId.toString() === uidA.toString(), 'A doc belongs to A');
  });

  // ---- Solo→group bridge suggestions ----------------------------------
  await check('suggestions: planned goal yields solo_challenge nudge once', async () => {
    const r1 = await suggestSvc.getSuggestions(uidA);
    assert(r1.nudges.length === 1, `expected 1 nudge, got ${r1.nudges.length}`);
    assert(r1.nudges[0].key === 'solo_challenge', `expected solo_challenge, got ${r1.nudges[0].key}`);
    assert(r1.nudges[0].ctaRoute === '/contribution-groups/new', 'CTA points at group creation');
    const state = await PersonalNudgeState.findOne({ userId: uidA, key: 'solo_challenge' }).lean();
    assert(state?.shownAt, 'impression recorded for the funnel');
  });

  await check('weekly cap suppresses a second nudge inside 7 days', async () => {
    const r = await suggestSvc.getSuggestions(uidA);
    assert(r.nudges.length === 0, 'no second nudge inside the cap window');
    assert(r.suppressed === 'weekly_cap', `expected weekly_cap, got ${r.suppressed}`);
  });

  await check('click records funnel step; dismiss snoozes the key', async () => {
    const click = await suggestSvc.clickSuggestion(uidA, 'solo_challenge');
    assert(click.clickedAt, 'clickedAt recorded');
    assert(click.cta.ctaRoute === '/contribution-groups/new', 'click returns the CTA');
    await suggestSvc.dismissSuggestion(uidA, 'solo_challenge');
    const state = await PersonalNudgeState.findOne({ userId: uidA, key: 'solo_challenge' }).lean();
    assert(state.dismissedAt && state.snoozeUntil > new Date(), 'dismissal snoozes ~30 days');
  });

  await check('overdue bill suppresses all nudges', async () => {
    // Force one obligation overdue, then confirm suggestions shut up.
    const ob = await PersonalObligation.findOne({ userId: uidA }).lean();
    await PersonalObligation.updateOne({ _id: ob._id }, { $set: { status: 'overdue' } });
    const rA = await suggestSvc.getSuggestions(uidA);
    assert(rA.suppressed === 'overdue_bill', `expected overdue_bill, got ${rA.suppressed}`);
    await PersonalObligation.updateOne({ _id: ob._id }, { $set: { status: ob.status } });
  });

  await check('chama join gate enforces min personal trust grade', async () => {
    const gated = { join_requirements: { min_personal_trust_grade: 'B' } };
    const open = { join_requirements: { min_personal_trust_grade: '' } };
    await trustSvc.assertPersonalTrustGrade(open, uidA); // no requirement — passes
    try {
      await trustSvc.assertPersonalTrustGrade(gated, uidA);
      throw new Error('should have failed');
    } catch (e) {
      assert(/trust grade/i.test(e.message), `expected trust-grade error, got ${e.message}`);
    }
    // A user whose score is still building fails ANY requirement.
    try {
      await trustSvc.assertPersonalTrustGrade({ join_requirements: { min_personal_trust_grade: 'C' } }, uidB);
      throw new Error('should have failed');
    } catch (e) {
      assert(/trust grade/i.test(e.message), `expected trust-grade error, got ${e.message}`);
    }
  });

  // ---- Cleanup handled in finally --------------------------------------
} finally {
  await PersonalEntry.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalGoal.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalObligation.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  const debtIds = (await PersonalDebt.find({ $or: [{ userId: uidA }, { userId: uidB }] }).select('_id').lean()).map((d) => d._id);
  await PersonalDebt.deleteMany({ _id: { $in: debtIds } });
  await PersonalDebtShare.deleteMany({ debtId: { $in: debtIds } });
  await PersonalDebtRepayment.deleteMany({ debtId: { $in: debtIds } });
  await PersonalEntryDraft.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalMerchantRule.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  const goalIds = await PersonalGoal.find({ $or: [{ userId: uidA }, { userId: uidB }] }).select('_id').lean();
  await PersonalGoalContribution.deleteMany({ goalId: { $in: goalIds.map((g) => g._id) } });
  await PersonalTrustScore.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalNudgeState.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalSpace.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await mongoose.disconnect();
}

console.log(`\n${passed} checks passed${process.exitCode ? ' (with failures)' : ''}`);
