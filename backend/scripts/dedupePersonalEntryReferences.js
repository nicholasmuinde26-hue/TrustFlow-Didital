/**
 * Dedupe PersonalEntry {userId, reference} pairs before the partial unique
 * index `userId_reference_unique` can build.
 *
 * Strategy: within each duplicate group keep the NEWEST entry's reference
 * (it's the one most likely to be the "real" imported record) and null the
 * reference on the older copies — the money records themselves are preserved,
 * only the idempotency key is dropped.
 *
 * Run: node scripts/dedupePersonalEntryReferences.js
 * Safe to re-run (no-op once clean).
 */
import mongoose from 'mongoose';
import 'dotenv/config';
import PersonalEntry from '../src/models/PersonalEntry.js';

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI is not set');
  process.exit(1);
}

await mongoose.connect(uri);
console.log(`connected: ${mongoose.connection.name}`);

const dupes = await PersonalEntry.aggregate([
  { $match: { reference: { $type: 'string' } } },
  { $group: { _id: { userId: '$userId', reference: '$reference' }, ids: { $push: '$_id' }, n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } },
]);

console.log(`found ${dupes.length} duplicate (userId, reference) group(s)`);

let cleared = 0;
for (const group of dupes) {
  // Keep the newest document's reference; clear the rest.
  const docs = await PersonalEntry.find({ _id: { $in: group.ids } })
    .sort({ createdAt: -1 })
    .select('_id')
    .lean();
  const stale = docs.slice(1).map((d) => d._id);
  if (stale.length) {
    const res = await PersonalEntry.updateMany(
      { _id: { $in: stale } },
      { $set: { reference: null } }
    );
    cleared += res.modifiedCount;
  }
}

console.log(`cleared reference on ${cleared} older duplicate entr${cleared === 1 ? 'y' : 'ies'}`);

// Build the unique index now that duplicates are gone.
await PersonalEntry.syncIndexes();
console.log('indexes synced — userId_reference_unique is live');
await mongoose.disconnect();
