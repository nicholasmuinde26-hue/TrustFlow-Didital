/**
 * Secure admin-provisioned official seats that predate the claim_pending
 * fix.
 *
 * Before the fix, approveWorkspaceRequest created ChamaMembership rows
 * with status 'active' for stub users (isPhoneVerified: false). Anyone
 * who later completed OTP on that phone inherited the official role
 * instantly — no proof-of-claim step, no verification level.
 *
 * This script flips every ACTIVE membership whose user has never proven
 * their phone (isPhoneVerified !== true) to status 'pending' +
 * claim_pending: true. The seat activates automatically the first time
 * that user completes OTP verification (auth.service.verifyOtp).
 *
 * Run: node scripts/secureProvisionedMemberships.js [--dry-run]
 * Safe to re-run (idempotent).
 */
import mongoose from 'mongoose';
import 'dotenv/config';
import User from '../src/models/User.js';
import ChamaMembership from '../src/models/ChamaMembership.js';

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI is not set');
  process.exit(1);
}

const dryRun = process.argv.includes('--dry-run');

await mongoose.connect(uri);
console.log(`connected: ${mongoose.connection.name}${dryRun ? ' (dry run)' : ''}`);

// Unverified users = accounts whose phone has never been OTP-proven.
const unverifiedIds = (
  await User.find({ isPhoneVerified: { $ne: true } }).select('_id').lean()
).map((u) => u._id);

console.log(`unverified users: ${unverifiedIds.length}`);
if (unverifiedIds.length === 0) {
  console.log('nothing to do');
  await mongoose.disconnect();
  process.exit(0);
}

const exposed = await ChamaMembership.find({
  user_id: { $in: unverifiedIds },
  status: 'active',
})
  .select('user_id chama_id role')
  .lean();

console.log(`active memberships held by unverified users: ${exposed.length}`);
for (const m of exposed) {
  console.log(`  - user ${m.user_id} -> chama ${m.chama_id} as ${m.role}`);
}

if (!dryRun && exposed.length > 0) {
  const res = await ChamaMembership.updateMany(
    { _id: { $in: exposed.map((m) => m._id) } },
    { $set: { status: 'pending', claim_pending: true, accepted_at: null } }
  );
  console.log(`flipped ${res.modifiedCount} membership(s) to pending-claim`);
} else if (dryRun) {
  console.log('dry run — no changes written');
}

await mongoose.disconnect();
