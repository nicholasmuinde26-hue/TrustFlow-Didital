import mongoose from "mongoose";

const businessItemSchema = new mongoose.Schema(
  {
    business_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    // Denormalized owning chama (copied from the parent Business) so module
    // gating is a single-field check. Backfilled by
    // src/scripts/backfillMarketplaceOwnership.js; drift is fixed by the
    // nightly marketplace suspension reconciliation job.
    owner_chama_id: { type: mongoose.Schema.Types.ObjectId, ref: "Chama", default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    sku: { type: String, trim: true, default: "" },
    barcode: { type: String, trim: true, default: "", index: true },
    category: { type: String, default: "General", trim: true },
    description: { type: String, default: "", trim: true, maxlength: 500 },
    price: { type: Number, required: true, min: 0 },
    online_price: { type: Number, default: null, min: 0 },
    cost_price: { type: Number, default: 0, min: 0 },
    quantity: { type: Number, required: true, default: 0, min: 0 },
    reorder_level: { type: Number, default: 5, min: 0 },
    batch_number: { type: String, trim: true, default: "" },
    expiry_date: { type: Date, default: null, index: true },
    // false for things like services/menu items that aren't counted as
    // physical stock — quantity is ignored and they're always orderable
    track_stock: { type: Boolean, default: true },
    visible_online: { type: Boolean, default: true, index: true },
    icon: { type: String, default: "📦" },
    image_url: { type: String, default: "" },
    status: { type: String, enum: ["active", "archived"], default: "active" },
  },
  { timestamps: true }
);

businessItemSchema.index({ business_id: 1, visible_online: 1 });
businessItemSchema.index({ business_id: 1, category: 1 });

// Populate owner_chama_id from the parent business on create. Only runs
// for new docs - later drift is repaired by the backfill script / nightly
// reconciliation job rather than a query on every save.
businessItemSchema.pre("save", async function () {
  if (!this.isNew || this.owner_chama_id) return;
  const business = await mongoose.model("Business").findById(this.business_id).select("owner_chama_id owner_type owner_id").lean();
  this.owner_chama_id = business?.owner_chama_id || (business?.owner_type === "chama" ? business.owner_id : null);
});

export default mongoose.models.BusinessItem || mongoose.model("BusinessItem", businessItemSchema);
