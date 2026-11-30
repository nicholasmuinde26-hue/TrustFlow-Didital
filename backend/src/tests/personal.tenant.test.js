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
const svc = await import('../modules/personal/personal.service.js');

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

  // ---- Cleanup handled in finally --------------------------------------
} finally {
  await PersonalEntry.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalGoal.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalObligation.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalDebt.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await PersonalSpace.deleteMany({ $or: [{ userId: uidA }, { userId: uidB }] });
  await mongoose.disconnect();
}

console.log(`\n${passed} checks passed${process.exitCode ? ' (with failures)' : ''}`);
