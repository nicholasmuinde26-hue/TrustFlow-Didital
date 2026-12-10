import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import ExternalLoanRequest from '../models/ExternalLoanRequest.js';
import MemberDisbursement from '../models/MemberDisbursement.js';
import { assignRegistryUnits, moveRegistryUnitsToMember, registerLenderReceipt } from '../modules/externalLoans/externalLoanItemRegistry.service.js';

async function backfill() {
  await connectDatabase();
  const requests = await ExternalLoanRequest.find({ purpose: 'items', status: { $in: ['disbursed', 'repaid', 'defaulted'] } }).lean();
  let registered = 0;
  let assigned = 0;
  let handedOver = 0;
  for (const request of requests) {
    registered += (await registerLenderReceipt({ request, userId: request.disbursement?.recordedBy || null })).length;
    const memberRows = await MemberDisbursement.find({ externalLoanId: request._id, disbursementType: 'item', status: { $in: ['planned', 'approved', 'disbursed', 'repaid', 'defaulted'] } });
    for (const memberDisbursement of memberRows) {
      const items = await assignRegistryUnits({ requestId: request._id, chamaId: request.chamaId, memberDisbursement });
      assigned += items.length;
      if (['disbursed', 'repaid', 'defaulted'].includes(memberDisbursement.status)) {
        const units = memberDisbursement.itemDetails?.units?.length
          ? memberDisbursement.itemDetails.units
          : [{ serialNumber: memberDisbursement.itemDetails?.serialNumber, condition: memberDisbursement.itemDetails?.condition }];
        await moveRegistryUnitsToMember({ memberDisbursement, userId: memberDisbursement.disbursedBy, units });
        handedOver += units.length;
      }
    }
  }
  console.log(`External loan item registry backfill complete: ${registered} units registered, ${assigned} units linked, ${handedOver} unit handovers reconciled.`);
}

backfill()
  .catch((error) => { console.error('External loan item registry backfill failed:', error); process.exitCode = 1; })
  .finally(async () => { await mongoose.disconnect(); });
