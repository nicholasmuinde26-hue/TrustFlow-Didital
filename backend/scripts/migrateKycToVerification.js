/**
 * Migrate reviewed member KYC into the person-level verification ladder.
 *
 * ChamaMemberKyc records were reviewed by leadership by eye — they are
 * evidence the group vouched for the person, NOT registry-verified IDs.
 * Per the verification plan they map to L2 "vouched", never L4.
 *
 * For every ChamaMemberKyc with status 'verified' and a reviewer, this
 * creates a VerificationAttestation {source: 'kyc_migration'} from the
 * reviewer to the member in that workspace, then refreshes each subject's
 * UserVerification doc. effectiveLevel() counts the attestation (or the
 * KYC row itself) as an L2 workspace vouch.
 *
 * Run: node scripts/migrateKycToVerification.js [--dry-run]
 * Safe to re-run (idempotent — existing attestations are skipped).
 */
import mongoose from 'mongoose';
import 'dotenv/config';
import ChamaMemberKyc from '../src/models/ChamaMemberKyc.js';
import ChamaMembership from '../src/models/ChamaMembership.js';
import VerificationAttestation from '../src/models/VerificationAttestation.js';
import UserVerification from '../src/models/UserVerification.js';
import { refreshUserVerification } from '../src/modules/verification/verification.service.js';

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI is not set');
  process.exit(1);
}

const dryRun = process.argv.includes('--dry-run');

await mongoose.connect(uri);
console.log(`connected: ${mongoose.connection.name}${dryRun ? ' (dry run)' : ''}`);

const verifiedKycs = await ChamaMemberKyc.find({ status: 'verified' })
  .select('membership_id chama_id reviewed_by reviewed_at')
  .lean();

console.log(`verified member KYC records: ${verifiedKycs.length}`);

let created = 0;
let skipped = 0;
const touchedUsers = new Set();

for (const kyc of verifiedKycs) {
  const membership = await ChamaMembership.findById(kyc.membership_id)
    .select('user_id role')
    .lean();
  if (!membership?.user_id || !kyc.reviewed_by || !kyc.chama_id) {
    skipped += 1;
    continue;
  }

  const exists = await VerificationAttestation.findOne({
    subjectUserId: membership.user_id,
    attesterUserId: kyc.reviewed_by,
    workspaceId: kyc.chama_id,
    source: 'kyc_migration',
    revokedAt: null,
  }).select('_id').lean();

  if (exists) {
    skipped += 1;
    continue;
  }

  if (!dryRun) {
    await VerificationAttestation.create({
      subjectUserId: membership.user_id,
      attesterUserId: kyc.reviewed_by,
      workspaceId: kyc.chama_id,
      attesterRole: membership.role || '',
      source: 'kyc_migration',
      createdAt: kyc.reviewed_at || new Date(),
    });
  }
  created += 1;
  touchedUsers.add(String(membership.user_id));
}

console.log(`attestations ${dryRun ? 'would create' : 'created'}: ${created}, skipped: ${skipped}`);

if (!dryRun) {
  for (const userId of touchedUsers) {
    await refreshUserVerification(userId);
    await UserVerification.updateOne(
      { userId },
      { $set: { kycMigratedAt: new Date() } }
    );
  }
  console.log(`refreshed verification docs: ${touchedUsers.size}`);
}

await mongoose.disconnect();
console.log('done');
