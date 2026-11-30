import mongoose from 'mongoose';
import Chama from '../../models/Chama.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import AppError from '../../utils/AppError.js';
import { raiseDispute, listDisputes, resolveDispute } from './obligationDispute.service.js';

async function getContext(workspaceId, userId) {
  if (!mongoose.Types.ObjectId.isValid(workspaceId)) throw new AppError('Invalid workspace ID', 400);
  const chama = await Chama.findById(workspaceId);
  if (!chama) throw new AppError('Disputes are only available for Chama workspaces', 404);
  const membership = await ChamaMembership.findOne({ chama_id: workspaceId, user_id: userId, status: 'active' });
  if (!membership) throw new AppError('You are not an active member of this Chama', 403);
  return { chama, membership };
}

export async function raiseObligationDispute(req, res, next) {
  try {
    const { chama, membership } = await getContext(req.params.workspaceId, req.user._id);
    const dispute = await raiseDispute({
      chama,
      membership,
      userId: req.user._id,
      obligationId: req.params.obligationId,
      body: req.body,
    });
    res.status(201).json({ success: true, data: { dispute } });
  } catch (error) { next(error); }
}

export async function listObligationDisputes(req, res, next) {
  try {
    const { chama, membership } = await getContext(req.params.workspaceId, req.user._id);
    const disputes = await listDisputes({
      chama,
      membership,
      status: req.query.status,
      obligationId: req.query.obligationId,
    });
    res.json({ success: true, data: { disputes } });
  } catch (error) { next(error); }
}

export async function resolveObligationDispute(req, res, next) {
  try {
    const { chama, membership } = await getContext(req.params.workspaceId, req.user._id);
    const dispute = await resolveDispute({
      chama,
      resolver: { role: membership.role, user_id: req.user._id },
      disputeId: req.params.disputeId,
      body: req.body,
    });
    res.json({ success: true, data: { dispute } });
  } catch (error) { next(error); }
}
