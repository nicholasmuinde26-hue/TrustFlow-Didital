/**
 * VERIFICATION LADDER — person-level tests (needs MongoDB)
 * Run: node src/tests/verification.tenant.test.js
 *
 * Covers UserVerification levels, device binding (L1), workspace vouches
 * (L2 via attestations and migrated member KYC), the join gate, audit
 * USER scope, and B-isolation of verification state.
 */
import mongoose from 'mongoose';
import { randomUUID, createHmac } from 'node:crypto';

const TEST_URI = process.env.MONGODB_TEST_URI || 'mongodb://localhost:27017/chamamanager_test';

let passed = 0;
const check = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exitCode = 1; }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// app.js import order avoids the pre-existing circular-import TDZ in
// ussd.service's dependency chain — same workaround as ussd.personal.test.
await import('../app.js');

const { default: User } = await import('../models/User.js');
const { default: UserVerification } = await import('../models/UserVerification.js');
const { default: UserDevice } = await import('../models/UserDevice.js');
const { default: VerificationAttestation } = await import('../models/VerificationAttestation.js');
const { default: ChamaMemberKyc } = await import('../models/ChamaMemberKyc.js');
const { default: ChamaMembership } = await import('../models/ChamaMembership.js');
const { default: PersonalTrustScore } = await import('../models/PersonalTrustScore.js');
const svc = await import('../modules/verification/verification.service.js');
const vouch = await import('../modules/verification/vouch.service.js');
const guardian = await import('../modules/verification/guardian.service.js');
const { hashOtp } = await import('../modules/auth/auth.service.js');
const { default: GuardianLink } = await import('../models/GuardianLink.js');
const { createAuditLog, AUDIT_SCOPE_TYPES } = await import('../services/audit.service.js');
const identity = await import('../modules/verification/identity.service.js');
const risk = await import('../modules/verification/risk.service.js');
const env = (await import('../config/env.js')).default;

const tag = randomUUID().slice(0, 8);
const uidA = new mongoose.Types.ObjectId();
const uidB = new mongoose.Types.ObjectId();
const uidC = new mongoose.Types.ObjectId(); // attester
const uidD = new mongoose.Types.ObjectId(); // second attester
const chamaId = new mongoose.Types.ObjectId();
const otherChamaId = new mongoose.Types.ObjectId();

const createdUserIds = [];
const mkUser = (id, phoneVerified = true, birthYear = null) => {
  createdUserIds.push(id);
  return User.create({ _id: id, name: `V${tag}`, phone: `+2547${String(id).slice(-8)}`, isPhoneVerified: phoneVerified, birth_year: birthYear });
};

console.log('Verification ladder tests\n');

try {
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 4000 });
  console.log(`  connected: ${mongoose.connection.name}\n`);
  assert(mongoose.connection.name.includes('test'), 'refusing to run against a non-test database');

  await mkUser(uidA);
  await mkUser(uidB, false);
  await mkUser(uidC);
  await mkUser(uidD);

  // ---- Global levels ----------------------------------------------------
  await check('phone-verified user materializes at L0', async () => {
    const view = await svc.getMyVerification(uidA);
    assert(view.level === 0, `expected L0, got ${view.level}`);
    assert(view.levelKey === 'L0' && view.levelLabel === 'Phone verified', 'label wrong');
    assert(view.signals.phoneVerified === true, 'phone signal missing');
    assert(view.nextSteps.length > 0, 'next steps missing');
    assert(/not legal identity/i.test(view.disclaimer), 'disclaimer missing');
  });

  await check('unverified phone stays below L0 signals', async () => {
    const view = await svc.getMyVerification(uidB);
    assert(view.globalLevel === 0, `expected global 0, got ${view.globalLevel}`);
  });

  await check('binding a device lifts the account to L1', async () => {
    await svc.bindDevice(uidA, { deviceId: `dev-${tag}-1`, platform: 'android', label: 'Pixel' });
    const view = await svc.getMyVerification(uidA);
    assert(view.level === 1, `expected L1, got ${view.level}`);
    assert(view.signals.deviceBound === true, 'device signal missing');
  });

  await check('device list + revoke drops back to L0', async () => {
    const devices = await svc.listDevices(uidA);
    assert(devices.length === 1 && devices[0].deviceId === `dev-${tag}-1`, 'device not listed');
    await svc.revokeDevice(uidA, `dev-${tag}-1`);
    const view = await svc.getMyVerification(uidA);
    assert(view.level === 0, `expected L0 after revoke, got ${view.level}`);
    const stillThere = await svc.listDevices(uidA);
    assert(stillThere[0].revokedAt !== null, 'revokedAt not set');
  });

  await check('invalid device id rejected', async () => {
    try {
      await svc.bindDevice(uidA, { deviceId: 'x' });
      throw new Error('should have failed');
    } catch (e) {
      assert(/Invalid device/i.test(e.message), `expected invalid-device, got ${e.message}`);
    }
  });

  // ---- Workspace vouch (L2) ----------------------------------------------
  await check('single member attestation is not enough for L2', async () => {
    await VerificationAttestation.create({
      subjectUserId: uidA, attesterUserId: uidC, workspaceId: chamaId,
      attesterRole: 'member', source: 'manual',
    });
    const lvl = await svc.effectiveLevel(uidA, chamaId);
    assert(lvl === 0, `expected 0 with one member attestation, got ${lvl}`);
  });

  await check('two distinct member attestations earn L2 in that workspace only', async () => {
    await VerificationAttestation.create({
      subjectUserId: uidA, attesterUserId: uidD, workspaceId: chamaId,
      attesterRole: 'member', source: 'manual',
    });
    const lvl = await svc.effectiveLevel(uidA, chamaId);
    assert(lvl === 2, `expected L2, got ${lvl}`);
    const other = await svc.effectiveLevel(uidA, otherChamaId);
    assert(other === 0, `L2 leaked to another workspace: ${other}`);
    const global = await svc.effectiveLevel(uidA, null);
    assert(global === 0, `L2 leaked into global level: ${global}`);
  });

  await check('one official attestation alone earns L2', async () => {
    const uidE = new mongoose.Types.ObjectId();
    await mkUser(uidE);
    await VerificationAttestation.create({
      subjectUserId: uidE, attesterUserId: uidC, workspaceId: chamaId,
      attesterRole: 'treasurer', source: 'manual',
    });
    const lvl = await svc.effectiveLevel(uidE, chamaId);
    assert(lvl === 2, `expected L2 from official attestation, got ${lvl}`);
  });

  await check('revoked attestation no longer counts', async () => {
    const uidF = new mongoose.Types.ObjectId();
    await mkUser(uidF);
    const att = await VerificationAttestation.create({
      subjectUserId: uidF, attesterUserId: uidC, workspaceId: chamaId,
      attesterRole: 'treasurer', source: 'manual',
    });
    att.revokedAt = new Date();
    await att.save();
    const lvl = await svc.effectiveLevel(uidF, chamaId);
    assert(lvl === 0, `expected 0 after revoke, got ${lvl}`);
  });

  await check('verified member KYC counts as workspace vouch (pre-migration)', async () => {
    const uidG = new mongoose.Types.ObjectId();
    await mkUser(uidG);
    const mem = await ChamaMembership.create({ user_id: uidG, chama_id: chamaId, role: 'member', status: 'active' });
    await ChamaMemberKyc.create({
      chama_id: chamaId, membership_id: mem._id, id_number: `ID${tag}`,
      selfie_url: 'x', id_document_url: 'x', status: 'verified', reviewed_by: uidC, reviewed_at: new Date(),
    });
    const lvl = await svc.effectiveLevel(uidG, chamaId);
    assert(lvl === 2, `expected L2 from verified KYC, got ${lvl}`);
  });

  // ---- L3 proven ----------------------------------------------------------
  await check('trust score >= 60 lifts global level to L3', async () => {
    await PersonalTrustScore.create({ userId: uidA, status: 'ready', score: 72, grade: 'B', overallTier: 'verified' });
    const lvl = await svc.effectiveLevel(uidA, null);
    assert(lvl === 3, `expected L3, got ${lvl}`);
  });

  await check('self-capped score (<=59) does not reach L3', async () => {
    const uidH = new mongoose.Types.ObjectId();
    await mkUser(uidH);
    await PersonalTrustScore.create({ userId: uidH, status: 'ready', score: 55, grade: 'C', overallTier: 'self' });
    const lvl = await svc.effectiveLevel(uidH, null);
    assert(lvl === 0, `expected 0, got ${lvl}`);
  });

  // ---- Join gate ----------------------------------------------------------
  await check('assertVerificationLevel enforces join_requirements', async () => {
    const chama = { _id: chamaId, join_requirements: { min_verification_level: 'L2' } };
    // uidB: unverified phone, no vouch → should fail with VERIFICATION_REQUIRED
    try {
      await svc.assertVerificationLevel(chama, uidB);
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 403, `expected 403, got ${e.statusCode}`);
      assert(e.code === 'VERIFICATION_REQUIRED', `expected code, got ${e.code}`);
      assert(e.requiredLevel === 'L2' && e.currentLevel === 'L0', `levels wrong: ${e.requiredLevel}/${e.currentLevel}`);
    }
    // uidA: vouched in this chama (and L3 globally now) → passes
    await svc.assertVerificationLevel(chama, uidA);
  });

  await check('empty min_verification_level means no gate', async () => {
    const chama = { _id: chamaId, join_requirements: { min_verification_level: '' } };
    await svc.assertVerificationLevel(chama, uidB); // must not throw
  });

  // ---- Age band / junior ---------------------------------------------------
  await check('birth year sets ageBand; minor gets junior limits', async () => {
    const uidI = new mongoose.Types.ObjectId();
    const minorYear = new Date().getFullYear() - 15;
    await mkUser(uidI, true, minorYear);
    await svc.refreshUserVerification(uidI);
    const view = await svc.getMyVerification(uidI);
    assert(view.ageBand === 'minor', `expected minor, got ${view.ageBand}`);
    assert(view.limits?.junior === true && view.limits.noLoans === true, 'junior limits missing');
    assert(view.nextSteps.length === 0, 'minors should not see upgrade nags');
  });

  // ---- Audit USER scope -----------------------------------------------------
  await check('USER-scope audit entries chain correctly', async () => {
    await createAuditLog({
      actorUserId: uidA,
      scopeType: AUDIT_SCOPE_TYPES.USER,
      action: 'VERIFICATION_LEVEL_CHANGED',
      resourceType: 'UserVerification',
      resourceId: uidA,
      before: { level: 0 },
      after: { level: 1 },
    });
    const { default: AuditLog } = await import('../models/AuditLog.js');
    const entry = await AuditLog.findOne({ scopeType: 'USER', resourceId: uidA }).sort({ sequence: -1 }).lean();
    assert(entry && entry.hash && entry.sequence > 0, 'audit entry missing chain fields');
  });

  // ---- Vouching (P3) ---------------------------------------------------------
  const uidJ = new mongoose.Types.ObjectId(); // subject (pending member)
  const uidK = new mongoose.Types.ObjectId(); // member attester
  const uidL = new mongoose.Types.ObjectId(); // official attester
  const uidM = new mongoose.Types.ObjectId(); // non-member
  const uidN = new mongoose.Types.ObjectId(); // minor subject
  await mkUser(uidJ); await mkUser(uidK); await mkUser(uidL); await mkUser(uidM);
  const minorYear = new Date().getFullYear() - 16;
  await mkUser(uidN, true, minorYear);
  await svc.refreshUserVerification(uidN);

  const memJ = await ChamaMembership.create({ user_id: uidJ, chama_id: chamaId, role: 'member', status: 'pending' });
  const memK = await ChamaMembership.create({ user_id: uidK, chama_id: chamaId, role: 'member', status: 'active' });
  const memL = await ChamaMembership.create({ user_id: uidL, chama_id: chamaId, role: 'treasurer', status: 'active' });
  await ChamaMembership.create({ user_id: uidN, chama_id: chamaId, role: 'member', status: 'pending' });

  await check('attester without a bound device cannot vouch', async () => {
    try {
      await vouch.attestMember({ chamaId, memberId: memJ._id, attesterUserId: uidK });
      throw new Error('should have failed');
    } catch (e) {
      assert(/trusted device/i.test(e.message), `expected L1 message, got ${e.message}`);
    }
  });

  await check('non-member cannot vouch', async () => {
    await svc.bindDevice(uidM, { deviceId: `dev-${tag}-m`, platform: 'web' });
    try {
      await vouch.attestMember({ chamaId, memberId: memJ._id, attesterUserId: uidM });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 403, `expected 403, got ${e.statusCode}`);
    }
  });

  await svc.bindDevice(uidK, { deviceId: `dev-${tag}-k`, platform: 'android' });
  await svc.bindDevice(uidL, { deviceId: `dev-${tag}-l`, platform: 'ios' });

  await check('member attestation accepted; single member vouch is not yet L2', async () => {
    const res = await vouch.attestMember({ chamaId, memberId: memJ._id, attesterUserId: uidK, note: 'know them' });
    assert(res.attestation?.source === 'manual', 'attestation not created');
    assert(res.vouchLevel === 0, `expected vouchLevel 0 with one member vouch, got ${res.vouchLevel}`);
  });

  await check('duplicate live attestation rejected', async () => {
    try {
      await vouch.attestMember({ chamaId, memberId: memJ._id, attesterUserId: uidK });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 409, `expected 409, got ${e.statusCode}`);
    }
  });

  await check('self-vouch rejected', async () => {
    try {
      await vouch.attestMember({ chamaId, memberId: memK._id, attesterUserId: uidK });
      throw new Error('should have failed');
    } catch (e) {
      assert(/yourself/i.test(e.message), `expected self-vouch error, got ${e.message}`);
    }
  });

  await check('minor subject cannot be vouched', async () => {
    const memN = await ChamaMembership.findOne({ user_id: uidN, chama_id: chamaId });
    try {
      await vouch.attestMember({ chamaId, memberId: memN._id, attesterUserId: uidK });
      throw new Error('should have failed');
    } catch (e) {
      assert(/Junior|guardian/i.test(e.message), `expected junior error, got ${e.message}`);
    }
  });

  await check('one official attestation completes L2 for the subject', async () => {
    const res = await vouch.attestMember({ chamaId, memberId: memJ._id, attesterUserId: uidL });
    assert(res.subjectLevel === 2, `expected subject L2, got ${res.subjectLevel}`);
    assert(res.subjectLevelLabel === 'Vouched', 'label wrong');
  });

  await check('member vouches list shows live attestations', async () => {
    const list = await vouch.listMemberVouches({ chamaId, memberId: memJ._id });
    assert(list.length === 2 && list.every((a) => a.live), `expected 2 live vouches, got ${list.length}`);
    assert(list.some((a) => a.attesterRole === 'treasurer'), 'official vouch missing');
  });

  await check('attester can revoke own vouch; level stays L2 via official', async () => {
    const att = await VerificationAttestation.findOne({ subjectUserId: uidJ, attesterUserId: uidK, revokedAt: null });
    const res = await vouch.revokeAttestation({ chamaId, attestationId: att._id, actorUserId: uidK });
    assert(res.attestation.revokedAt, 'not revoked');
    assert(res.subjectLevel === 2, `expected still L2 via official, got ${res.subjectLevel}`);
  });

  await check('plain member cannot revoke another attester\'s vouch', async () => {
    const att = await VerificationAttestation.findOne({ subjectUserId: uidJ, attesterUserId: uidL, revokedAt: null });
    try {
      await vouch.revokeAttestation({ chamaId, attestationId: att._id, actorUserId: uidK });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 403, `expected 403, got ${e.statusCode}`);
    }
  });

  await check('revoking the last vouch drops the subject below L2', async () => {
    const att = await VerificationAttestation.findOne({ subjectUserId: uidJ, attesterUserId: uidL, revokedAt: null });
    const res = await vouch.revokeAttestation({ chamaId, attestationId: att._id, actorUserId: uidL });
    assert(res.subjectLevel === 0, `expected L0 after last revoke, got ${res.subjectLevel}`);
  });

  await check('monthly vouch cap enforced', async () => {
    // uidK already has 1 attestation in the window (the revoked one still
    // counts — the cap limits creation, not live vouches). Top it up to
    // the cap with direct docs, then the next real attest must 429.
    const cap = 10;
    const existing = await VerificationAttestation.countDocuments({
      attesterUserId: uidK, createdAt: { $gte: new Date(Date.now() - 30 * 864e5) },
    });
    for (let i = existing; i < cap; i += 1) {
      await VerificationAttestation.create({
        subjectUserId: new mongoose.Types.ObjectId(),
        attesterUserId: uidK,
        workspaceId: otherChamaId,
        attesterRole: 'member',
        source: 'manual',
      });
    }
    const s2 = new mongoose.Types.ObjectId();
    await mkUser(s2);
    await ChamaMembership.create({ user_id: uidK, chama_id: otherChamaId, role: 'member', status: 'active' });
    const m2 = await ChamaMembership.create({ user_id: s2, chama_id: otherChamaId, role: 'member', status: 'pending' });
    try {
      await vouch.attestMember({ chamaId: otherChamaId, memberId: m2._id, attesterUserId: uidK });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 429, `expected 429, got ${e.statusCode}: ${e.message}`);
    }
  });

  // ---- Guardian consent (P4) ---------------------------------------------------
  const uidMinor = new mongoose.Types.ObjectId();
  const uidGuardian = new mongoose.Types.ObjectId();
  const juniorYear = new Date().getFullYear() - 15;
  const guardianPhone = '254712000099';
  await User.create({ _id: uidMinor, name: `Minor${tag}`, phone: `+2547${String(uidMinor).slice(-8)}`, isPhoneVerified: true, birth_year: juniorYear });
  createdUserIds.push(uidMinor);
  await User.create({ _id: uidGuardian, name: `Guard${tag}`, phone: guardianPhone, isPhoneVerified: true, birth_year: new Date().getFullYear() - 40 });
  createdUserIds.push(uidGuardian);
  await svc.refreshUserVerification(uidMinor);
  await svc.refreshUserVerification(uidGuardian);

  await check('adult account cannot invite a guardian', async () => {
    try {
      await guardian.inviteGuardian(uidGuardian, { guardianPhone: '0712000111' });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 400, `expected 400, got ${e.statusCode}`);
    }
  });

  await check('minor invite creates pending link and rejects bad guardian', async () => {
    try {
      await guardian.inviteGuardian(uidMinor, { guardianPhone: 'notaphone' });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 400, `expected 400, got ${e.statusCode}`);
    }
    // Unknown guardian phone → 404 (needs an account first)
    try {
      await guardian.inviteGuardian(uidMinor, { guardianPhone: '0712999888' });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 404, `expected 404, got ${e.statusCode}`);
    }
    const res = await guardian.inviteGuardian(uidMinor, { guardianPhone: '0712000099' });
    assert(res.status === 'pending' && res.guardianName, 'pending link not created');
  });

  await check('consent with wrong OTP fails and counts attempts', async () => {
    try {
      await guardian.consentGuardian(uidGuardian, { guardianPhone: '0712000099', otpCode: '000000' });
      throw new Error('should have failed');
    } catch (e) {
      assert(/Incorrect consent code/i.test(e.message), `expected otp error, got ${e.message}`);
    }
    const link = await GuardianLink.findOne({ minorUserId: uidMinor, status: 'pending' });
    assert(link.otpAttempts === 1, `expected 1 attempt, got ${link.otpAttempts}`);
  });

  await check('correct OTP activates the link', async () => {
    const link = await GuardianLink.findOne({ minorUserId: uidMinor, status: 'pending' });
    link.otpCodeHash = hashOtp('123456');
    link.otpExpiresAt = new Date(Date.now() + 60000);
    await link.save();
    const res = await guardian.consentGuardian(uidGuardian, { guardianPhone: '0712000099', otpCode: '123456' });
    assert(res.status === 'active', `expected active, got ${res.status}`);
    const after = await GuardianLink.findById(link._id);
    assert(after.status === 'active' && after.consentAt, 'consentAt not set');
    assert(after.otpCodeHash === null, 'otp hash not cleared');
  });

  await check('second invite while active is rejected', async () => {
    try {
      await guardian.inviteGuardian(uidMinor, { guardianPhone: '0712000099' });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 409, `expected 409, got ${e.statusCode}`);
    }
  });

  await check('links list shows both directions; activity is totals-only', async () => {
    const minorView = await guardian.listGuardianLinks(uidMinor);
    const guardianView = await guardian.listGuardianLinks(uidGuardian);
    assert(minorView.asMinor.length === 1 && minorView.asMinor[0].status === 'active', 'minor view wrong');
    assert(guardianView.asGuardian.length === 1 && guardianView.asGuardian[0].otherName.includes('Minor'), 'guardian view wrong');

    const link = await GuardianLink.findOne({ minorUserId: uidMinor, status: 'active' });
    const activity = await guardian.guardianActivity(uidGuardian, link._id);
    assert(activity.minorName && activity.verificationLevel, 'activity missing fields');
    assert(activity.note && /Totals only/i.test(activity.note), 'totals-only note missing');
    assert(!activity.entries && !activity.transactions, 'activity leaks transaction data');
  });

  await check('non-party cannot view activity; revoke works both ways', async () => {
    const link = await GuardianLink.findOne({ minorUserId: uidMinor, status: 'active' });
    try {
      await guardian.guardianActivity(uidC, link._id);
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 404, `expected 404, got ${e.statusCode}`);
    }
    const res = await guardian.revokeGuardianLink(uidGuardian, link._id);
    assert(res.revoked === true, 'revoke failed');
    const after = await GuardianLink.findById(link._id);
    assert(after.status === 'revoked' && after.revokedBy.toString() === uidGuardian.toString(), 'revokedBy wrong');
  });

  // ---- ID step-up (P5) -------------------------------------------------------
  const uidV1 = new mongoose.Types.ObjectId(); // verified via stub
  const uidV2 = new mongoose.Types.ObjectId(); // duplicate attempt
  const uidV3 = new mongoose.Types.ObjectId(); // failed (…99)
  const uidV4 = new mongoose.Types.ObjectId(); // manual_review (…00)
  const uidW = new mongoose.Types.ObjectId();  // webhook path
  const uidCl = new mongoose.Types.ObjectId(); // claimedIdHash migration
  for (const id of [uidV1, uidV2, uidV3, uidV4, uidW]) await mkUser(id);
  await User.create({ _id: uidCl, name: `Cl${tag}`, phone: `+2547${String(uidCl).slice(-8)}`, isPhoneVerified: true, birth_year: 1990, id_number: '87654321' });
  createdUserIds.push(uidCl);

  await check('Kenyan ID validator accepts 8 and 9 digits only', async () => {
    assert(identity.isValidKenyanId('12345678'), '8-digit ID rejected');
    assert(identity.isValidKenyanId('123456789'), '9-digit Maisha Namba rejected');
    assert(!identity.isValidKenyanId('1234567'), '7-digit accepted');
    assert(!identity.isValidKenyanId('1234567890'), '10-digit accepted');
    assert(!identity.isValidKenyanId('abcdefgh'), 'letters accepted');
    assert(!identity.isValidKenyanId(''), 'empty accepted');
  });

  await check('consent is required before any ID check', async () => {
    try {
      await identity.startIdentityVerification(uidV1, { idNumber: '12345678' });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 400, `expected 400, got ${e.statusCode}`);
    }
  });

  await check('junior accounts cannot start ID verification', async () => {
    try {
      await identity.startIdentityVerification(uidMinor, { idNumber: '12345678', consent: true });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 403 && e.code === 'JUNIOR_RESTRICTED', `expected 403 JUNIOR_RESTRICTED, got ${e.statusCode} ${e.code}`);
    }
  });

  await check('malformed ID rejected', async () => {
    try {
      await identity.startIdentityVerification(uidV1, { idNumber: '12345', consent: true });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 400, `expected 400, got ${e.statusCode}`);
    }
  });

  await check('stub provider verifies a good ID → L4, raw number never stored', async () => {
    const res = await identity.startIdentityVerification(uidV1, { idNumber: '12345678', consent: true });
    assert(res.status === 'verified', `expected verified, got ${res.status}`);
    const view = await svc.getMyVerification(uidV1);
    assert(view.levelKey === 'L4' && view.identity?.status === 'verified', `expected L4, got ${view.levelKey}/${view.identity?.status}`);
    const doc = await UserVerification.findOne({ userId: uidV1 }).lean();
    assert(doc.identity.idHash && doc.identity.idHash.length === 64, 'idHash missing');
    assert(!JSON.stringify(doc.identity).includes('12345678'), 'raw ID number leaked into identity doc');
    assert(doc.identity.consentAt, 'consentAt not recorded');
    assert(doc.identity.provider === 'stub', `expected provider stub, got ${doc.identity.provider}`);
  });

  await check('verified account cannot restart; failed attempt hits cooldown', async () => {
    try {
      await identity.startIdentityVerification(uidV1, { idNumber: '87654321', consent: true });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 409, `expected 409 already-verified, got ${e.statusCode}`);
    }
    // uidV3 ends in 99 → stub fails; an immediate retry is inside cooldown.
    const res = await identity.startIdentityVerification(uidV3, { idNumber: '12345699', consent: true });
    assert(res.status === 'failed', `expected failed, got ${res.status}`);
    try {
      await identity.startIdentityVerification(uidV3, { idNumber: '12345698', consent: true });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 429, `expected 429 cooldown, got ${e.statusCode}`);
    }
  });

  await check('stub routes …00 IDs to manual review', async () => {
    const res = await identity.startIdentityVerification(uidV4, { idNumber: '12345600', consent: true });
    assert(res.status === 'manual_review', `expected manual_review, got ${res.status}`);
    const view = await svc.getMyVerification(uidV4);
    assert(view.levelKey !== 'L4', 'manual_review must not reach L4');
  });

  await check('duplicate ID hash on another account is blocked', async () => {
    try {
      await identity.startIdentityVerification(uidV2, { idNumber: '12345678', consent: true });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 409, `expected 409 duplicate, got ${e.statusCode}`);
    }
  });

  await check('webhook requires a valid HMAC signature and applies results', async () => {
    const idHash = svc.hashIdNumber('55555555');
    await UserVerification.create({
      userId: uidW,
      identity: { status: 'pending', method: 'registry', provider: 'stub', providerRef: 'wh-test-1', idHash, lastAttemptAt: new Date() },
    });
    const body = { providerRef: 'wh-test-1', status: 'verified' };
    const sign = (payload) => createHmac('sha256', env.identityWebhookSecret).update(JSON.stringify(payload)).digest('hex');

    try {
      await identity.handleIdentityWebhook({ provider: 'stub', body, signature: 'bad' });
      throw new Error('should have failed');
    } catch (e) {
      assert(e.statusCode === 401, `expected 401, got ${e.statusCode}`);
    }

    const res = await identity.handleIdentityWebhook({ provider: 'stub', body, signature: sign(body) });
    assert(res.status === 'verified', `expected verified, got ${res.status}`);
    const view = await svc.getMyVerification(uidW);
    assert(view.levelKey === 'L4', `expected L4 via webhook, got ${view.levelKey}`);
  });

  await check('webhook result on duplicate hash downgrades to manual_review', async () => {
    // uidV2 claimed nothing (blocked), so use a fresh pending doc carrying
    // the same idHash as uidV1's verified ID.
    const dupHash = svc.hashIdNumber('12345678');
    await UserVerification.create({
      userId: uidV2,
      identity: { status: 'pending', method: 'registry', provider: 'stub', providerRef: 'wh-dup-1', idHash: dupHash, lastAttemptAt: new Date() },
    });
    const body = { providerRef: 'wh-dup-1', status: 'verified' };
    const sign = (payload) => createHmac('sha256', env.identityWebhookSecret).update(JSON.stringify(payload)).digest('hex');
    const res = await identity.handleIdentityWebhook({ provider: 'stub', body, signature: sign(body) });
    assert(res.status === 'manual_review', `expected manual_review, got ${res.status}`);
  });

  await check('legacy id_number migrates to claimedIdHash (never raw)', async () => {
    await svc.refreshUserVerification(uidCl);
    const doc = await UserVerification.findOne({ userId: uidCl }).lean();
    assert(doc.identity.claimedIdHash === svc.hashIdNumber('87654321'), 'claimedIdHash not populated');
    assert(doc.identity.status !== 'verified', 'self-declared ID must not count as verified');
  });

  // ---- Risk signals (P6) -----------------------------------------------------
  // Stub provider maps phone suffix → outcome: …0 swapped, …1 clean+established.
  const uidR0 = new mongoose.Types.ObjectId(); // ends 0 → SIM swap
  const uidR1 = new mongoose.Types.ObjectId(); // ends 1 → clean
  await User.create({ _id: uidR0, name: `R0${tag}`, phone: '2547000000000', isPhoneVerified: true, birth_year: 1990 });
  await User.create({ _id: uidR1, name: `R1${tag}`, phone: '2547000000001', isPhoneVerified: true, birth_year: 1990 });
  createdUserIds.push(uidR0, uidR1);

  await check('new device bind triggers SIM-swap check on swapped number', async () => {
    await svc.refreshUserVerification(uidR0);
    await svc.bindDevice(uidR0, { deviceId: 'risk-dev-1', platform: 'android' });
    const doc = await UserVerification.findOne({ userId: uidR0 }).lean();
    assert(doc.signals.simSwapStatus === 'swapped', `expected swapped, got ${doc.signals.simSwapStatus}`);
    assert(doc.signals.simSwapCheckedAt, 'simSwapCheckedAt not set');
    assert(doc.signals.lastSimSwapAt, 'lastSimSwapAt not set');
    assert(doc.signals.networkAgeFlag === 'unknown', `expected unknown, got ${doc.signals.networkAgeFlag}`);
    assert(doc.signals.imsiHash && doc.signals.imsiHash.length === 32, 'imsiHash missing');
    const view = await svc.getMyVerification(uidR0);
    assert(view.signals.simSwapStatus === 'swapped' && view.signals.simSwapChecked, 'view missing risk signals');
  });

  await check('repeat check inside interval is cooldown-skipped; force bypasses', async () => {
    const again = await risk.checkPhoneRisk(uidR0, { trigger: 'manual' });
    assert(again.checked === false && again.reason === 'cooldown', `expected cooldown, got ${JSON.stringify(again)}`);
    const forced = await risk.checkPhoneRisk(uidR0, { trigger: 'manual', force: true });
    assert(forced.checked === true && forced.simSwapStatus === 'swapped', `expected checked, got ${JSON.stringify(forced)}`);
  });

  await check('clean number records clean + established signals', async () => {
    await svc.refreshUserVerification(uidR1);
    const res = await risk.checkPhoneRisk(uidR1, { trigger: 'manual', force: true });
    assert(res.checked === true && res.simSwapStatus === 'clean', `expected clean, got ${JSON.stringify(res)}`);
    const doc = await UserVerification.findOne({ userId: uidR1 }).lean();
    assert(doc.signals.networkAgeFlag === 'established', `expected established, got ${doc.signals.networkAgeFlag}`);
  });

  // ---- Isolation -------------------------------------------------------------
  await check('user B verification state is independent of A', async () => {
    const viewB = await svc.getMyVerification(uidB);
    assert(viewB.level === 0, `B should be L0, got ${viewB.level}`);
    const devicesB = await svc.listDevices(uidB);
    assert(devicesB.length === 0, 'B sees A devices');
  });

} finally {
  // ---- Cleanup ---------------------------------------------------------------
  // AuditLog entries are append-only by design and cannot be deleted —
  // the USER-scope test entry stays in the test DB harmlessly.
  const userIds = createdUserIds;
  await UserVerification.deleteMany({ userId: { $in: userIds } });
  await UserDevice.deleteMany({ userId: { $in: userIds } });
  await VerificationAttestation.deleteMany({
    $or: [{ subjectUserId: { $in: userIds } }, { attesterUserId: { $in: userIds } }],
  });
  await ChamaMemberKyc.deleteMany({ chama_id: chamaId });
  await ChamaMembership.deleteMany({ user_id: { $in: userIds } });
  await PersonalTrustScore.deleteMany({ userId: { $in: userIds } });
  await GuardianLink.deleteMany({
    $or: [{ minorUserId: { $in: userIds } }, { guardianUserId: { $in: userIds } }],
  });
  // guardianActivity provisions a PersonalSpace for the minor — clean it.
  const { default: PersonalSpace } = await import('../models/PersonalSpace.js');
  const { default: PersonalEntry } = await import('../models/PersonalEntry.js');
  const spaceIds = (await PersonalSpace.find({ userId: { $in: userIds } }).select('_id').lean()).map((s) => s._id);
  await PersonalEntry.deleteMany({ spaceId: { $in: spaceIds } });
  await PersonalSpace.deleteMany({ _id: { $in: spaceIds } });
  await User.deleteMany({ _id: { $in: userIds } });
  await mongoose.disconnect();
}

console.log(`\n${passed} checks passed`);
