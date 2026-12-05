import mongoose from 'mongoose';
import Business from '../models/Business.js';
import BusinessItem from '../models/BusinessItem.js';
import MarketplaceListing from '../models/MarketplaceListing.js';

/**
 * Backfill: denormalized owner_chama_id on Business / BusinessItem /
 * MarketplaceListing
 * ================================================================
 *
 * Module gating and marketplace suspension need the owning chama on the
 * document itself (single-field check, no per-request join). This script
 * fills owner_chama_id from the source of truth:
 *
 *   Business.owner_type 'chama' -> owner_id
 *   BusinessItem / MarketplaceListing -> parent Business.owner_chama_id
 *
 * Idempotent: only writes documents whose value is missing or wrong, so it
 * is safe to re-run (also safe while the app is live - it only touches
 * owner_chama_id, never business data).
 *
 * Usage: node src/scripts/backfillMarketplaceOwnership.js [--dry-run]
 */
export async function runBackfillMarketplaceOwnership({ dryRun = false, batchSize = 500 } = {}) {
  const summary = { businesses: 0, businessItems: 0, listings: 0, failed: 0 };

  // 1) Business: owner_chama_id mirrors owner_type/owner_id.
  const businesses = await Business.find({ owner_type: 'chama' })
    .select('_id owner_id owner_chama_id')
    .lean();
  for (const b of businesses) {
    const expected = String(b.owner_id);
    if (String(b.owner_chama_id || '') === expected) continue;
    if (!dryRun) {
      await Business.updateOne({ _id: b._id }, { $set: { owner_chama_id: b.owner_id } });
    }
    summary.businesses += 1;
  }
  // User-owned businesses must not carry a stale chama id.
  const userBusinesses = await Business.find({ owner_type: { $ne: 'chama' }, owner_chama_id: { $ne: null } })
    .select('_id owner_chama_id')
    .lean();
  for (const b of userBusinesses) {
    if (!dryRun) await Business.updateOne({ _id: b._id }, { $set: { owner_chama_id: null } });
    summary.businesses += 1;
  }

  // Business -> chama map for the child collections.
  const chamaByBusiness = new Map(businesses.map((b) => [String(b._id), b.owner_id]));

  // 2) BusinessItem + MarketplaceListing: copy from parent business.
  for (const [Model, key] of [[BusinessItem, 'businessItems'], [MarketplaceListing, 'listings']]) {
    const cursor = Model.find({}).select('_id business_id owner_chama_id').lean().cursor();
    const ops = [];
    for await (const doc of cursor) {
      const expected = chamaByBusiness.get(String(doc.business_id)) || null;
      const current = doc.owner_chama_id ? String(doc.owner_chama_id) : null;
      if (current === (expected ? String(expected) : null)) continue;
      ops.push({ updateOne: { filter: { _id: doc._id }, update: { $set: { owner_chama_id: expected } } } });
      if (ops.length >= batchSize) {
        if (!dryRun) await Model.bulkWrite(ops);
        summary[key] += ops.length;
        ops.length = 0;
      }
    }
    if (ops.length) {
      if (!dryRun) await Model.bulkWrite(ops);
      summary[key] += ops.length;
    }
  }

  console.log(
    `Marketplace ownership backfill${dryRun ? ' (dry run)' : ''}: ` +
    `${summary.businesses} business(es), ${summary.businessItems} item(s), ${summary.listings} listing(s) updated`
  );
  return summary;
}

const isDirectRun = process.argv[1] &&
  import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}`;

if (isDirectRun) {
  const dryRun = process.argv.includes('--dry-run');
  const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/chamamanager';

  (async () => {
    try {
      await mongoose.connect(MONGODB_URI);
      console.log('Connected to MongoDB');
      await runBackfillMarketplaceOwnership({ dryRun });
    } catch (error) {
      console.error('Backfill failed:', error.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  })();
}
