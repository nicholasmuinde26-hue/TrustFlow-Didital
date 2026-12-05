import {
  optInStandingOrder,
  cancelStandingOrderForMember,
  listStandingOrders,
  getMyStandingOrder,
} from './standingOrder.service.js';
import { STANDING_ORDER_FREQUENCIES } from '../../models/StandingOrder.js';
import AppError from '../../utils/AppError.js';

const handle = (fn) => async (req, res, next) => {
  try {
    const result = await fn(req, res);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// POST /api/v1/chamas/:chamaId/standing-orders
// Member opts their own membership into a Ratiba standing order.
export const createStandingOrder = handle(async (req) => {
  const { amount, frequency, remarks } = req.body || {};
  if (amount === undefined || amount === null) throw new AppError('amount is required', 400);
  return optInStandingOrder({ req, amount, frequency, remarks });
});

// GET /api/v1/chamas/:chamaId/standing-orders/mine
export const getMyOrder = handle(async (req) => {
  const order = await getMyStandingOrder({ chamaId: req.params.chamaId, userId: req.user?.id || req.user?._id });
  return { order };
});

// GET /api/v1/chamas/:chamaId/standing-orders
// Treasurer/chairperson/secretary view of every standing order.
export const listOrders = handle(async (req) => {
  const role = req.membership?.role;
  if (!['treasurer', 'chairperson', 'secretary'].includes(role)) {
    throw new AppError('Only treasurer, chairperson or secretary can view all standing orders', 403);
  }
  return listStandingOrders({ chamaId: req.params.chamaId, status: req.query.status || null });
});

// POST /api/v1/chamas/:chamaId/standing-orders/:membershipId/cancel
// Body-less cancel; membershipId omitted cancels the caller's own order.
export const cancelOrder = handle(async (req) => {
  return cancelStandingOrderForMember({ req, membershipId: req.params.membershipId || null });
});

export const standingOrderFrequencies = STANDING_ORDER_FREQUENCIES;
