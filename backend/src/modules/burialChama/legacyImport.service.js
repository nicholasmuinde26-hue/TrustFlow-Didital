import LegacyImportBatch from '../../models/LegacyImportBatch.js';
import LegacyImportRecord from '../../models/LegacyImportRecord.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import BurialChamaService from './burialChama.service.js';
import { encryptField, hashField } from '../../utils/fieldEncryption.js';
import { assertDocumentDataUri, cleanUrl } from '../../utils/imageData.js';

// ======================================================
// LEGACY IMPORT SERVICE
// ======================================================
// Digitizes paper registers / notebooks: officials create a
// batch, attach page images, transcribe rows, verify them,
// then import verified rows as beneficiaries via the
// standard beneficiary pipeline (relationship + family-limit
// rules still apply).
// ======================================================

const OFFICIAL_ROLES = ['chairperson', 'treasurer', 'secretary'];
const ALL_STAFF = [...OFFICIAL_ROLES, 'committee_member'];
const SOURCE_TYPES = ['paper_register', 'notebook', 'photos', 'mixed', 'manual'];
const RELATIONSHIPS = [
  'self', 'spouse', 'child', 'parent', 'parent_in_law', 'sibling',
  'grandparent', 'grandchild', 'uncle', 'aunt', 'niece', 'nephew',
  'cousin', 'guardian', 'other',
];

const assertRole = (role, allowed = ALL_STAFF) => {
  if (!allowed.includes(role)) throw new Error('Only burial officials can manage legacy imports');
};

const splitName = (full) => {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first_name: '', last_name: '' };
  if (parts.length === 1) return { first_name: parts[0], last_name: parts[0] };
  return { first_name: parts[0], last_name: parts.slice(1).join(' ') };
};

const cleanImageUrl = (raw) => {
  const value = String(raw || '');
  if (!value) return null;
  if (value.startsWith('data:')) return assertDocumentDataUri(value, { label: 'Register page image' });
  return cleanUrl(value, 2000) || null;
};

const applyIdFields = (target, nationalId) => {
  const id = String(nationalId || '').trim();
  if (!id) {
    target.national_id = null;
    target.national_id_encrypted = null;
    target.national_id_hash = null;
    target.national_id_last4 = null;
    return;
  }
  const encrypted = encryptField(id);
  target.national_id = null;
  target.national_id_encrypted = encrypted.ciphertext;
  target.national_id_hash = hashField(id);
  target.national_id_last4 = encrypted.last4;
};

const refreshCounts = async (batchId) => {
  const counts = await LegacyImportRecord.aggregate([
    { $match: { batch_id: batchId } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
  ]);
  const record_counts = { total: 0, pending: 0, verified: 0, rejected: 0, imported: 0 };
  for (const row of counts) {
    record_counts.total += row.n;
    if (row._id === 'pending_review') record_counts.pending += row.n;
    else if (row._id === 'verified') record_counts.verified += row.n;
    else if (row._id === 'rejected' || row._id === 'duplicate') record_counts.rejected += row.n;
    else if (row._id === 'imported') record_counts.imported += row.n;
  }
  await LegacyImportBatch.updateOne({ _id: batchId }, { $set: { record_counts } });
  return record_counts;
};

const getBatchOrThrow = async (batchId, chamaId) => {
  const batch = await LegacyImportBatch.findOne({ _id: batchId, chama_id: chamaId });
  if (!batch) throw new Error('Import batch not found');
  return batch;
};

class LegacyImportService {
  static async listBatches(chamaId, role) {
    assertRole(role);
    const batches = await LegacyImportBatch.find({ chama_id: chamaId }).sort({ createdAt: -1 }).limit(100).lean();
    return batches;
  }

  static async createBatch(chamaId, data, userId, role) {
    assertRole(role, OFFICIAL_ROLES);
    const name = String(data?.name || '').trim();
    if (!name) throw new Error('Batch name is required');
    const sourceType = SOURCE_TYPES.includes(data?.source_type) ? data.source_type : 'mixed';
    return LegacyImportBatch.create({
      chama_id: chamaId,
      name: name.slice(0, 200),
      description: String(data?.description || '').slice(0, 1000),
      source_type: sourceType,
      status: 'draft',
      created_by: userId,
    });
  }

  static async getBatch(batchId, chamaId, role) {
    assertRole(role);
    const batch = await getBatchOrThrow(batchId, chamaId);
    const records = await LegacyImportRecord.find({ batch_id: batch._id })
      .sort({ page_number: 1, createdAt: 1 })
      .limit(2000)
      .lean();
    return { batch, records };
  }

  static async updateBatch(batchId, chamaId, data, userId, role) {
    assertRole(role, OFFICIAL_ROLES);
    const batch = await getBatchOrThrow(batchId, chamaId);
    if (data?.name !== undefined) batch.name = String(data.name).trim().slice(0, 200) || batch.name;
    if (data?.description !== undefined) batch.description = String(data.description).slice(0, 1000);
    if (data?.source_type && SOURCE_TYPES.includes(data.source_type)) batch.source_type = data.source_type;
    if (data?.status === 'in_review' && batch.status === 'draft') batch.status = 'in_review';
    await batch.save();
    return batch;
  }

  static async addRecord(batchId, chamaId, data, userId, role) {
    assertRole(role, OFFICIAL_ROLES);
    const batch = await getBatchOrThrow(batchId, chamaId);
    if (batch.status === 'completed' || batch.status === 'cancelled') {
      throw new Error('This batch is closed');
    }

    const memberName = String(data?.member_name || '').trim().slice(0, 200);
    if (!memberName) throw new Error('Member name is required');

    const relationship = RELATIONSHIPS.includes(data?.relationship) ? data.relationship : 'other';
    const record = new LegacyImportRecord({
      batch_id: batch._id,
      chama_id: chamaId,
      page_number: Number.isFinite(Number(data?.page_number)) ? Number(data.page_number) : null,
      image_url: cleanImageUrl(data?.image_url),
      member_name: memberName,
      phone: String(data?.phone || '').trim().slice(0, 20),
      relationship,
      custom_relationship: relationship === 'other' ? String(data?.custom_relationship || '').trim().slice(0, 100) : '',
      notes: String(data?.notes || '').slice(0, 1000),
      raw_text: String(data?.raw_text || '').slice(0, 4000),
      status: 'pending_review',
    });
    applyIdFields(record, data?.national_id);
    await record.save();

    if (batch.status === 'draft') {
      batch.status = 'in_review';
      await batch.save();
    }
    await refreshCounts(batch._id);
    return record;
  }

  static async updateRecord(batchId, recordId, chamaId, data, userId, role) {
    assertRole(role, OFFICIAL_ROLES);
    const batch = await getBatchOrThrow(batchId, chamaId);
    const record = await LegacyImportRecord.findOne({ _id: recordId, batch_id: batch._id, chama_id: chamaId });
    if (!record) throw new Error('Record not found');
    if (record.status === 'imported') throw new Error('Imported records cannot be edited');

    const action = data?.action;
    if (action === 'verify') {
      if (!record.member_name) throw new Error('Record has no member name to verify');
      record.status = 'verified';
      record.verified_by = userId;
      record.verified_at = new Date();
      record.rejection_reason = '';
    } else if (action === 'reject') {
      record.status = 'rejected';
      record.rejection_reason = String(data?.reason || '').slice(0, 500);
    } else if (action === 'reopen') {
      if (!['verified', 'rejected', 'duplicate'].includes(record.status)) throw new Error('Only reviewed records can be reopened');
      record.status = 'pending_review';
      record.verified_by = null;
      record.verified_at = null;
      record.rejection_reason = '';
    } else {
      // Field edits are only allowed while still pending review.
      if (record.status !== 'pending_review') throw new Error('Verify or reject the record before editing is locked');
      if (data?.member_name !== undefined) {
        const name = String(data.member_name).trim().slice(0, 200);
        if (!name) throw new Error('Member name is required');
        record.member_name = name;
      }
      if (data?.phone !== undefined) record.phone = String(data.phone).trim().slice(0, 20);
      if (data?.relationship !== undefined && RELATIONSHIPS.includes(data.relationship)) record.relationship = data.relationship;
      if (data?.custom_relationship !== undefined) record.custom_relationship = String(data.custom_relationship).slice(0, 100);
      if (data?.notes !== undefined) record.notes = String(data.notes).slice(0, 1000);
      if (data?.raw_text !== undefined) record.raw_text = String(data.raw_text).slice(0, 4000);
      if (data?.page_number !== undefined) record.page_number = Number.isFinite(Number(data.page_number)) ? Number(data.page_number) : null;
      if (data?.image_url !== undefined) record.image_url = cleanImageUrl(data.image_url);
      if (data?.national_id !== undefined) applyIdFields(record, data.national_id);
    }

    await record.save();
    await refreshCounts(batch._id);
    return record;
  }

  /**
   * Import a verified record as a Beneficiary under the chosen membership.
   * Runs the standard beneficiary pipeline so relationship and family-limit
   * rules still apply.
   */
  static async importRecord(batchId, recordId, chamaId, data, userId, role) {
    assertRole(role, OFFICIAL_ROLES);
    const batch = await getBatchOrThrow(batchId, chamaId);
    const record = await LegacyImportRecord.findOne({ _id: recordId, batch_id: batch._id, chama_id: chamaId });
    if (!record) throw new Error('Record not found');
    if (record.status !== 'verified') throw new Error('Only verified records can be imported');
    if (batch.status === 'completed' || batch.status === 'cancelled') throw new Error('This batch is closed');

    const membershipId = data?.membership_id;
    const membership = await ChamaMembership.findOne({ _id: membershipId, chama_id: chamaId, status: 'active' });
    if (!membership) throw new Error('Choose an active membership in this chama');

    // Duplicate guard: same national ID already a beneficiary in this chama.
    if (record.national_id_hash) {
      const { default: Beneficiary } = await import('../../models/Beneficiary.js');
      const dupe = await Beneficiary.findOne({
        chama_id: chamaId,
        national_id_hash: record.national_id_hash,
        _id: { $ne: record.imported_beneficiary_id || undefined },
      }).select('_id').lean();
      if (dupe) {
        record.status = 'duplicate';
        record.rejection_reason = 'National ID already registered to a beneficiary in this chama';
        await record.save();
        await refreshCounts(batch._id);
        throw new Error(record.rejection_reason);
      }
    }

    const { first_name, last_name } = splitName(record.member_name);
    const beneficiary = await BurialChamaService.addBeneficiary(
      membership._id,
      {
        first_name,
        last_name,
        full_name: record.member_name,
        relationship: record.relationship,
        custom_relationship: record.custom_relationship || undefined,
        phone: record.phone || undefined,
        notes: `Imported from legacy register "${batch.name}"${record.notes ? ` — ${record.notes}` : ''}`,
      },
      userId,
      role,
      chamaId
    );

    // The record stores the national ID as ciphertext only (same pattern as
    // case PII), so hand the ciphertext straight to the beneficiary.
    if (record.national_id_encrypted) {
      const { default: Beneficiary } = await import('../../models/Beneficiary.js');
      await Beneficiary.updateOne(
        { _id: beneficiary._id },
        {
          $set: {
            national_id_encrypted: record.national_id_encrypted,
            national_id_hash: record.national_id_hash,
            national_id_last4: record.national_id_last4,
          },
        }
      );
    }

    record.status = 'imported';
    record.imported_beneficiary_id = beneficiary._id;
    record.imported_membership_id = membership._id;
    record.verified_by = record.verified_by || userId;
    record.verified_at = record.verified_at || new Date();
    await record.save();
    await refreshCounts(batch._id);
    return { record, beneficiary };
  }

  static async completeBatch(batchId, chamaId, userId, role) {
    assertRole(role, OFFICIAL_ROLES);
    const batch = await getBatchOrThrow(batchId, chamaId);
    if (batch.status === 'completed') return batch;
    const pending = await LegacyImportRecord.countDocuments({ batch_id: batch._id, status: { $in: ['pending_review', 'verified'] } });
    if (pending > 0) throw new Error(`${pending} record(s) still need review or import before closing the batch`);
    batch.status = 'completed';
    batch.completed_by = userId;
    batch.completed_at = new Date();
    await batch.save();
    return batch;
  }
}

export default LegacyImportService;
