import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import MarketplaceListing from '../../models/MarketplaceListing.js';
import PlatformAdminAuditLog from '../../models/PlatformAdminAuditLog.js';

const EXTERNAL_FIELDS = '+eligibleForExternalLoan +wholesalePrice +markupPercent +stockForExternalLoans +riskCategory';

export async function listEligibleItems({ category, search, limit = 50, includeIneligible = false }) {
  const filter = {
    moderation_status: 'approved',
    visibility: 'public',
    suspended_by_module: { $ne: true },
    category_slug: { $nin: ['rentals', 'services'] },
  };
  if (!includeIneligible) {
    filter.eligibleForExternalLoan = true;
    filter.stockForExternalLoans = { $gt: 0 };
    // A listing without a configured lender price cannot produce a trustworthy
    // request amount or member allocation total. Hide it from the borrower
    // catalog until an admin supplies the external-loan price.
    filter.wholesalePrice = { $gt: 0 };
  }
  if (category) filter.category_slug = String(category).trim().toLowerCase();
  if (category && ['rentals', 'services'].includes(String(category).trim().toLowerCase())) return [];
  if (search) filter.$text = { $search: String(search).trim() };
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  let query = MarketplaceListing.find(filter).select(`title slug description short_description price currency stock images thumbnail category_slug brand subcategory ${EXTERNAL_FIELDS}`).sort({ title: 1 }).limit(safeLimit).lean();
  const listings = await query;
  return listings.map((listing) => ({
    id: listing._id,
    listingId: listing._id,
    name: listing.title,
    slug: listing.slug,
    description: listing.short_description || listing.description,
    category: listing.category_slug,
    brand: listing.brand,
    subcategory: listing.subcategory,
    image: listing.thumbnail || listing.images?.[0] || null,
    wholesalePrice: listing.wholesalePrice,
    retailPrice: listing.price,
    eligibleForExternalLoan: Boolean(listing.eligibleForExternalLoan),
    stockForExternalLoans: Number(listing.stockForExternalLoans || 0),
    currency: listing.currency,
    markupPercent: listing.wholesalePrice > 0 ? Math.round(((listing.price - listing.wholesalePrice) / listing.wholesalePrice) * 10000) / 100 : null,
    availableQuantity: listing.stockForExternalLoans,
    riskCategory: listing.riskCategory,
  }));
}

export async function configureListing({ listingId, userId, body }) {
  if (!mongoose.isValidObjectId(listingId)) throw new AppError('Invalid marketplace listing ID', 400);
  const listing = await MarketplaceListing.findById(listingId).select(EXTERNAL_FIELDS);
  if (!listing) throw new AppError('Marketplace listing not found', 404);
  const before = {
    eligibleForExternalLoan: listing.eligibleForExternalLoan,
    wholesalePrice: listing.wholesalePrice,
    markupPercent: listing.markupPercent,
    stockForExternalLoans: listing.stockForExternalLoans,
    riskCategory: listing.riskCategory,
  };
  if (body.eligibleForExternalLoan !== undefined) {
    if (typeof body.eligibleForExternalLoan !== 'boolean') throw new AppError('eligibleForExternalLoan must be a boolean', 400);
    listing.eligibleForExternalLoan = body.eligibleForExternalLoan;
  }
  if (body.wholesalePrice !== undefined) {
    const value = Number(body.wholesalePrice);
    if (!Number.isFinite(value) || value <= 0) throw new AppError('wholesalePrice must be greater than zero', 400);
    listing.wholesalePrice = value;
  }
  if (body.stockForExternalLoans !== undefined) {
    const value = Number(body.stockForExternalLoans);
    if (!Number.isInteger(value) || value < 0) throw new AppError('stockForExternalLoans must be a non-negative whole number', 400);
    listing.stockForExternalLoans = value;
  }
  if (body.riskCategory !== undefined) {
    if (!['low', 'medium', 'high'].includes(body.riskCategory)) throw new AppError('riskCategory must be low, medium, or high', 400);
    listing.riskCategory = body.riskCategory;
  }
  if (listing.eligibleForExternalLoan && !(Number(listing.wholesalePrice) > 0)) throw new AppError('Set a wholesalePrice before making an item eligible', 400);
  if (listing.eligibleForExternalLoan && Number(listing.stockForExternalLoans) < 1) throw new AppError('Set stockForExternalLoans before making an item eligible', 400);
  listing.markupPercent = Number(listing.wholesalePrice) > 0
    ? Math.round(((Number(listing.price) - Number(listing.wholesalePrice)) / Number(listing.wholesalePrice)) * 10000) / 100
    : null;
  await listing.save();
  await PlatformAdminAuditLog.create({
    actorUserId: userId,
    action: 'EXTERNAL_LOAN_CATALOG_UPDATED',
    category: 'finance',
    metadata: { listingId, before, after: {
      eligibleForExternalLoan: listing.eligibleForExternalLoan,
      wholesalePrice: listing.wholesalePrice,
      markupPercent: listing.markupPercent,
      stockForExternalLoans: listing.stockForExternalLoans,
      riskCategory: listing.riskCategory,
    } },
  });
  return listing.toObject({ getters: false, virtuals: false });
}
