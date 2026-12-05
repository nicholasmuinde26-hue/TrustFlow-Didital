/**
 * USSD "My Money" (Personal Space) routing tests (needs MongoDB)
 * Run: node --test src/modules/ussd/__test__/ussd.personal.test.js
 *
 * Uses MONGODB_TEST_URI or the dedicated `chamamanager_test` database —
 * NEVER the dev/prod database. All fixtures are cleaned up in finally.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';

const TEST_URI = process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/chamamanager_test';

const { default: User } = await import('../../../models/User.js');
const { default: Chama } = await import('../../../models/Chama.js');
const { default: ChamaMembership } = await import('../../../models/ChamaMembership.js');
const { default: PersonalEntry } = await import('../../../models/PersonalEntry.js');
const { default: PersonalSpace } = await import('../../../models/PersonalSpace.js');
const { default: PersonalObligation } = await import('../../../models/PersonalObligation.js');
const { default: PersonalGoal } = await import('../../../models/PersonalGoal.js');
const { default: PersonalDebt } = await import('../../../models/PersonalDebt.js');
const { default: UssdSession } = await import('../../../models/UssdSession.js');
// Import the app first: ussd.service pulls loans -> finance -> contributionPlan,
// a module cycle that only resolves in the app's import order (pre-existing
// repo issue — finance.routes accesses contributionPlan exports at load time).
await import('../../../app.js');
const UssdMenuService = (await import('../ussd.service.js')).default;
const PersonalService = await import('../../personal/personal.service.js');

const PIN = '1234';
const pinHash = await bcrypt.hash(PIN, 10);
const tag = randomUUID().slice(0, 8);
const created = { users: [], chamas: [], memberships: [], sessions: [] };

const phone = () => `2547${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

const makeUser = async (extra = {}) => {
  const u = await User.create({
    name: `USSD Test ${tag}`,
    phone: phone(),
    status: 'active',
    ussd_pin: pinHash,
    ussd_failed_pin_attempts: 0,
    ...extra,
  });
  created.users.push(u._id);
  return u;
};

const makeChamaWithMember = async (userId, name) => {
  const chama = await Chama.create({ name: `${name} ${tag}`, monthly_savings: 100, created_by: userId });
  created.chamas.push(chama._id);
  const m = await ChamaMembership.create({ user_id: userId, chama_id: chama._id, role: 'member', status: 'active' });
  created.memberships.push(m._id);
  return { chama, membership: m };
};

const dial = (user, text, sessionId = `s-${randomUUID().slice(0, 8)}`) =>
  UssdMenuService.handle({ sessionId, phoneNumber: user.phone, text });

const spaceIdFor = async (userId) => (await PersonalSpace.findOne({ userId }).lean())._id;

try {
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 4000 });
  assert(mongoose.connection.name.includes('test'), 'refusing to run against a non-test database');

  // ---------- zero-chama user lands on My Money -----------------------
  const solo = await makeUser();

  await test('zero-chama: PIN then My Money menu (no workspace redirect)', async () => {
    const pin = await dial(solo, '');
    assert.match(pin.message, /PIN/i);
    const menu = await dial(solo, PIN);
    assert.match(menu.message, /MY MONEY/);
    assert.match(menu.message, /This month/);
    assert.match(menu.message, /Language \/ Lugha/);
    assert.equal(menu.endSession, false);
  });

  await test('add expense flow: amount -> category -> confirm -> saved', async () => {
    const space = await PersonalService.ensurePersonalSpace(solo._id);
    await dial(solo, `${PIN}*2`);                       // amount prompt
    const cats = await dial(solo, `${PIN}*2*500`);      // category list
    assert.match(cats.message, /Food/);
    const confirm = await dial(solo, `${PIN}*2*500*1`); // food
    assert.match(confirm.message, /Save expense KES 500/);
    const done = await dial(solo, `${PIN}*2*500*1*1`);
    assert.match(done.message, /Saved/);
    const entries = await PersonalEntry.find({ spaceId: space._id, entryType: 'expense' }).lean();
    assert.equal(entries.length, 1);
    assert.equal(Number(entries[0].amount.toString()), 500);
    assert.equal(entries[0].category, 'food');
    assert.match(entries[0].reference, /^ussd-/);
  });

  await test('replayed expense submission does not duplicate', async () => {
    const spaceId = await spaceIdFor(solo._id);
    const before = await PersonalEntry.countDocuments({ spaceId });
    // Same session + same path = same reference -> duplicate:true, no new row.
    const sessionId = `replay-${tag}`;
    await UssdMenuService.handle({ sessionId, phoneNumber: solo.phone, text: `${PIN}*2*700*2` });
    const first = await UssdMenuService.handle({ sessionId, phoneNumber: solo.phone, text: `${PIN}*2*700*2*1` });
    assert.match(first.message, /Saved/);
    const replay = await UssdMenuService.handle({ sessionId, phoneNumber: solo.phone, text: `${PIN}*2*700*2*1` });
    assert.match(replay.message, /already recorded/);
    const after = await PersonalEntry.countDocuments({ spaceId });
    assert.equal(after, before + 1, 'exactly one entry for the replayed submission');
  });

  await test('this-month summary and money-owed screens render', async () => {
    await PersonalService.createObligation(solo._id, { title: 'Rent', amount: 8000, dueDate: new Date(Date.now() + 864e5) });
    await PersonalService.createGoal(solo._id, { name: 'Emergency fund', targetAmount: 50000 });
    await PersonalService.createDebt(solo._id, { direction: 'borrowed', counterparty: 'John', principal: 3000 });

    const month = await dial(solo, `${PIN}*1`);
    assert.match(month.message, /THIS MONTH/);
    assert.match(month.message, /Net: KES/);

    const bills = await dial(solo, `${PIN}*4`);
    assert.match(bills.message, /BILLS DUE/);
    assert.match(bills.message, /Rent/);
    const paid = await dial(solo, `${PIN}*4*1`);
    assert.match(paid.message, /Marked paid/);

    const goals = await dial(solo, `${PIN}*5`);
    assert.match(goals.message, /SAVINGS GOALS/);
    assert.match(goals.message, /Emergency fund/);

    const owed = await dial(solo, `${PIN}*6`);
    assert.match(owed.message, /MONEY OWED/);
    assert.match(owed.message, /I OWE/);
    assert.match(owed.message, /John/);
  });

  // ---------- single-chama member: personal is last menu item ----------
  const member = await makeUser();
  await makeChamaWithMember(member._id, 'Jazuri');

  await test('single-chama menu keeps existing numbers; My Money is last', async () => {
    const menu = await dial(member, PIN);
    const lines = menu.message.split('\n').filter((l) => /^\d+\./.test(l));
    assert.ok(lines.length >= 5, 'menu has several items');
    assert.match(lines[lines.length - 1], /My Money/);
    const lastNum = lines.length; // items are numbered 1..N in order
    const personal = await dial(member, `${PIN}*${lastNum}`);
    assert.match(personal.message, /MY MONEY/);
    // Existing first item still account.
    const account = await dial(member, `${PIN}*1`);
    assert.match(account.message, /Role:/);
  });

  // ---------- multi-chama: picker gains a final My Money line ----------
  const multi = await makeUser();
  await makeChamaWithMember(multi._id, 'Jazuri');
  await makeChamaWithMember(multi._id, 'Baraka');

  await test('multi-chama picker lists My Money as final option', async () => {
    const picker = await dial(multi, PIN);
    const lines = picker.message.split('\n').filter((l) => /^\d+\./.test(l));
    assert.equal(lines.length, 3, 'two chamas + My Money');
    assert.match(lines[2], /My Money/);
    const personal = await dial(multi, `${PIN}*3`);
    assert.match(personal.message, /MY MONEY/);
    // Chama picks still work.
    const chamaMenu = await dial(multi, `${PIN}*1`);
    assert.doesNotMatch(chamaMenu.message, /MY MONEY\n1\. This month/);
  });

  // ---------- guest registration: name + age, no government ID ---------
  await test('guest registration: name then 18+ creates a verified account', async () => {
    const guestPhone = phone();
    const sessionId = `g-${tag}`;
    const menu = await UssdMenuService.handle({ sessionId, phoneNumber: guestPhone, text: '' });
    assert.match(menu.message, /Register/);
    const namePrompt = await UssdMenuService.handle({ sessionId, phoneNumber: guestPhone, text: '1' });
    assert.match(namePrompt.message, /full name/i);
    const agePrompt = await UssdMenuService.handle({ sessionId, phoneNumber: guestPhone, text: '1*Amina Juma' });
    assert.match(agePrompt.message, /18 years or older/);
    const done = await UssdMenuService.handle({ sessionId, phoneNumber: guestPhone, text: '1*Amina Juma*1' });
    assert.match(done.message, /account is created/);
    const u = await User.findOne({ phone: guestPhone }).lean();
    assert.ok(u, 'user created');
    assert.equal(u.name, 'Amina Juma');
    assert.equal(u.isPhoneVerified, true);
    assert.ok(!u.id_number, 'no ID collected at USSD registration');
    created.users.push(u._id);
  });

  await test('under-18 guest gets guardian message; no account created', async () => {
    const minorPhone = phone();
    const sessionId = `m-${tag}`;
    await UssdMenuService.handle({ sessionId, phoneNumber: minorPhone, text: '1*Baraka Otieno' });
    const res = await UssdMenuService.handle({ sessionId, phoneNumber: minorPhone, text: '1*Baraka Otieno*2' });
    assert.match(res.message, /parent or guardian/i);
    assert.equal(await User.countDocuments({ phone: minorPhone }), 0);
  });

  // ---------- provisioned-seat claim path --------------------------------
  // Admin-provisioned official seats for unverified users must stay
  // pending until the person proves the phone by OTP.
  await test('provisioned chair seat activates only after OTP claim', async () => {
    const stubPhone = phone();
    const stub = await User.create({
      name: `Stub ${tag}`, phone: stubPhone, status: 'unverified', isPhoneVerified: false,
    });
    created.users.push(stub._id);
    const chama = await Chama.create({ name: `Claim ${tag}`, monthly_savings: 100, created_by: stub._id });
    created.chamas.push(chama._id);
    const seat = await ChamaMembership.create({
      user_id: stub._id, chama_id: chama._id, role: 'chairperson',
      status: 'pending', claim_pending: true, payout_position: 1,
    });
    created.memberships.push(seat._id);

    const AuthService = await import('../../auth/auth.service.js');
    await User.updateOne(
      { _id: stub._id },
      { otpCodeHash: AuthService.hashOtp('654321'), otpExpiresAt: new Date(Date.now() + 60000), otpAttempts: 0 }
    );
    await AuthService.verifyOtp({ phone: stubPhone, otpCode: '654321' });

    const after = await ChamaMembership.findById(seat._id).lean();
    assert.equal(after.status, 'active', 'seat activates on phone proof');
    assert.equal(after.claim_pending, false);
  });

  // ---------- language still reachable from My Money --------------------
  await test('My Money -> Language switches to Kiswahili', async () => {
    const langMenu = await dial(solo, `${PIN}*7`);
    assert.match(langMenu.message, /LANGUAGE/);
    const set = await dial(solo, `${PIN}*7*2`);
    assert.match(set.message, /Kiswahili|Lugha/);
    const menu = await dial(solo, PIN);
    assert.match(menu.message, /PESA ZANGU/);
    // restore English for other tests' determinism
    await User.updateOne({ _id: solo._id }, { $set: { ussd_language: 'en' } });
  });
} finally {
  if (mongoose.connection.readyState === 1) {
    if (created.memberships.length) await ChamaMembership.deleteMany({ _id: { $in: created.memberships } });
    if (created.chamas.length) await Chama.deleteMany({ _id: { $in: created.chamas } });
    const spaceIds = await PersonalSpace.find({ userId: { $in: created.users } }).select('_id').lean();
    const sids = spaceIds.map((s) => s._id);
    if (sids.length) {
      await PersonalEntry.deleteMany({ spaceId: { $in: sids } });
      await PersonalObligation.deleteMany({ spaceId: { $in: sids } });
      await PersonalGoal.deleteMany({ spaceId: { $in: sids } });
      await PersonalDebt.deleteMany({ spaceId: { $in: sids } });
    }
    await PersonalSpace.deleteMany({ userId: { $in: created.users } });
    if (created.users.length) {
      await User.deleteMany({ _id: { $in: created.users } });
      await UssdSession.deleteMany({ user_id: { $in: created.users } }).catch(() => {});
    }
    await mongoose.disconnect();
  }
}
