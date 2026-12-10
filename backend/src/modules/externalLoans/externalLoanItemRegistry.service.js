import AppError from '../../utils/AppError.js';
import ExternalLoanItem from '../../models/ExternalLoanItem.js';
import mongoose from 'mongoose';

const itemKey = (itemId, itemName) => String(itemId || `name:${String(itemName || 'external-item').trim().toLowerCase()}`);

const seedUntrackedUnits = async ({ requestId, chamaId, memberDisbursement, needed, session, assign = true }) => {
  const quantity = Number(memberDisbursement.itemDetails?.quantity || 1);
  const itemName = memberDisbursement.itemDetails?.itemName || 'External loan item';
  const itemId = String(memberDisbursement.itemDetails?.itemId || '');
  const listingId = /^[a-f\d]{24}$/i.test(itemId) ? itemId : null;
  const registryItemKey = itemKey(itemId, itemName);
  const existingQuery = ExternalLoanItem.find({ externalLoanId: requestId, registryItemKey }).select('unitIndex');
  if (session) existingQuery.session(session);
  const existing = await existingQuery.lean();
  const indexes = new Set(existing.map((row) => Number(row.unitIndex)));
  const created = [];
  for (let unitIndex = 0; created.length < needed && unitIndex < quantity + existing.length + needed; unitIndex += 1) {
    if (indexes.has(unitIndex)) continue;
    const [row] = await ExternalLoanItem.create([{
      externalLoanId: requestId, memberDisbursementId: assign ? memberDisbursement._id : null,
      chamaId, membershipId: assign ? memberDisbursement.membershipId : null, listingId,
      itemId, registryItemKey, itemName, unitIndex, unitValue: Number(memberDisbursement.itemDetails?.unitValue || 0),
      currentLocation: 'chama', physicalLocation: 'Chama custody',
      movementHistory: [{ from: 'vericircle', to: 'chama', movedAt: new Date(), movedBy: memberDisbursement.disbursedBy || null, physicalLocation: 'Chama custody', reference: memberDisbursement.handoverReference || null, note: 'Registry entry backfilled for a previously received item' }],
    }], opts(session));
    created.push(row);
  }
  return created;
};

const opts = (session) => session ? { session } : {};

export async function registerLenderReceipt({ request, userId, session = null }) {
  if (!request.items?.length) return [];
  const created = [];
  for (const item of request.items || []) {
    const registryItemKey = itemKey(String(item.listingId), item.itemName);
    for (let unitIndex = 0; unitIndex < Number(item.quantity); unitIndex += 1) {
      const exists = await ExternalLoanItem.findOne({ externalLoanId: request._id, registryItemKey, unitIndex }, null, opts(session));
      if (exists) continue;
      const [row] = await ExternalLoanItem.create([{
        externalLoanId: request._id,
        chamaId: request.chamaId,
        listingId: item.listingId,
        itemId: String(item.listingId),
        registryItemKey,
        itemName: item.itemName,
        unitIndex,
        unitValue: Number(item.unitCost),
        currentLocation: 'chama',
        physicalLocation: 'Chama custody',
        movementHistory: [{ from: 'vericircle', to: 'chama', movedAt: request.disbursement.date, movedBy: userId, physicalLocation: 'Chama custody', reference: request.disbursement.reference || null, note: 'VeriCircle item loan received by chama' }],
      }], opts(session));
      created.push(row);
    }
  }
  return created;
}

export async function assignRegistryUnits({ requestId, chamaId, memberDisbursement, session = null }) {
  if (memberDisbursement.disbursementType !== 'item') return [];
  const quantity = Number(memberDisbursement.itemDetails?.quantity || 1);
  let assignedQuery = ExternalLoanItem.find({ memberDisbursementId: memberDisbursement._id, chamaId }).sort({ unitIndex: 1 });
  if (session) assignedQuery = assignedQuery.session(session);
  const assignedRows = await assignedQuery;
  if (assignedRows.length >= quantity) return assignedRows;
  const remaining = quantity - assignedRows.length;
  let query = ExternalLoanItem.find({
    externalLoanId: requestId,
    chamaId,
    registryItemKey: itemKey(memberDisbursement.itemDetails.itemId, memberDisbursement.itemDetails.itemName),
    currentLocation: 'chama',
    memberDisbursementId: null,
  }).sort({ unitIndex: 1 }).limit(remaining);
  if (session) query = query.session(session);
  let rows = await query;
  if (rows.length < remaining) {
    await seedUntrackedUnits({ requestId, chamaId, memberDisbursement, needed: remaining - rows.length, session, assign: false });
    query = ExternalLoanItem.find({ externalLoanId: requestId, chamaId, registryItemKey: itemKey(memberDisbursement.itemDetails.itemId, memberDisbursement.itemDetails.itemName), currentLocation: 'chama', memberDisbursementId: null }).sort({ unitIndex: 1 }).limit(remaining);
    if (session) query = query.session(session);
    rows = await query;
  }
  if (rows.length !== remaining) throw new AppError(`Item registry has ${rows.length} unassigned unit(s), but this member allocation needs ${remaining}`, 409);
  for (const row of rows) {
    row.memberDisbursementId = memberDisbursement._id;
    row.membershipId = memberDisbursement.membershipId;
    await row.save(opts(session));
  }
  return [...assignedRows, ...rows];
}

export async function moveRegistryUnitsToMember({ memberDisbursement, userId, units, session = null }) {
  const quantity = Number(memberDisbursement.itemDetails?.quantity || 1);
  let query = ExternalLoanItem.find({ memberDisbursementId: memberDisbursement._id, chamaId: memberDisbursement.chamaId }).sort({ unitIndex: 1 });
  if (session) query = query.session(session);
  let rows = await query;
  if (rows.length < quantity) {
    await seedUntrackedUnits({ requestId: memberDisbursement.externalLoanId, chamaId: memberDisbursement.chamaId, memberDisbursement, needed: quantity - rows.length, session });
    query = ExternalLoanItem.find({ memberDisbursementId: memberDisbursement._id, chamaId: memberDisbursement.chamaId }).sort({ unitIndex: 1 });
    if (session) query = query.session(session);
    rows = await query;
  }
  if (rows.length !== quantity) throw new AppError('The item registry does not match this allocation. Review item custody before handover.', 409);
  for (const [index, unit] of units.entries()) {
    const row = rows[index];
    if (!row) throw new AppError('An item unit is missing from the registry', 409);
    const serialNumber = String(unit.serialNumber || '').trim().toUpperCase();
    // Backfills may not have serial details for older handovers. Keep any
    // existing registry data instead of replacing it with empty values.
    if (serialNumber) {
      row.serialNumber = serialNumber;
      row.serialNumberNormalized = serialNumber.toLowerCase();
    }
    if (['new', 'used', 'refurbished'].includes(unit.condition)) row.condition = unit.condition;
    if (row.currentLocation === 'chama') {
      row.currentLocation = 'member';
      row.movementHistory.push({ from: 'chama', to: 'member', movedAt: memberDisbursement.disbursedAt || new Date(), movedBy: userId || memberDisbursement.disbursedBy || null, physicalLocation: 'Member custody', reference: memberDisbursement.handoverReference || null, note: 'Item handed over to assigned member' });
      row.physicalLocation = 'Member custody';
    }
    row.assignedAt ||= memberDisbursement.disbursedAt || new Date();
    await row.save(opts(session));
  }
  return rows;
}

export async function applyInspectionLocations({ memberDisbursement, userId, observations, session = null }) {
  for (const observation of observations) {
    const expected = String(observation.expectedSerialNumber || '').trim().toLowerCase();
    const row = await ExternalLoanItem.findOne({ memberDisbursementId: memberDisbursement._id, serialNumberNormalized: expected }, null, opts(session));
    if (!row) continue;
    const next = ['member', 'chama', 'recovered'].includes(observation.location) ? observation.location : row.currentLocation;
    const physicalLocation = observation.location === 'unknown' ? 'Location unknown; discrepancy reported' : observation.location === 'recovered' ? 'Recovered and returned' : observation.location === 'chama' ? 'Chama custody' : 'Member custody';
    if (next !== row.currentLocation) {
      row.movementHistory.push({ from: row.currentLocation, to: next, movedAt: new Date(), movedBy: userId, physicalLocation, note: `Physical inspection found unit at ${observation.location}` });
      row.currentLocation = next;
      if (next === 'member') row.assignedAt ||= new Date();
    }
    row.physicalLocation = physicalLocation;
    if (observation.location === 'recovered') row.returned = { returned: true, date: new Date(), condition: observation.observedCondition || row.condition || null, recordedBy: userId };
    await row.save(opts(session));
  }
}

export async function listRegistry({ chamaId = null, currentLocation = null, externalLoanId = null } = {}) {
  if (currentLocation && !['vericircle', 'chama', 'member', 'recovered'].includes(currentLocation)) throw new AppError('Item location filter is invalid', 400);
  if (chamaId && !mongoose.isValidObjectId(chamaId)) throw new AppError('Chama ID is invalid', 400);
  if (externalLoanId && !mongoose.isValidObjectId(externalLoanId)) throw new AppError('External loan ID is invalid', 400);
  const filter = {};
  if (chamaId) filter.chamaId = chamaId;
  if (currentLocation) filter.currentLocation = currentLocation;
  if (externalLoanId) filter.externalLoanId = externalLoanId;
  return ExternalLoanItem.find(filter)
    .populate('chamaId', 'name')
    .populate('externalLoanId', 'purpose status disbursement')
    .populate('memberDisbursementId', 'status handoverReference disbursedAt')
    .populate({ path: 'membershipId', select: 'user_id role', populate: { path: 'user_id', select: 'name' } })
    .sort({ updatedAt: -1, itemName: 1, unitIndex: 1 }).lean();
}
