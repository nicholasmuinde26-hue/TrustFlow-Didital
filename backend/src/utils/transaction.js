import mongoose from "mongoose";

/**
 * MongoDB transactions only work on replica sets (and mongos). The dev
 * standalone mongod can't run them, so every money-moving service checks
 * the topology first and degrades to sequential writes when unsupported —
 * exactly what the finance engine and payout service already do.
 */
export const canUseTransactions = () => {
  const topology = mongoose.connection?.client?.topology;
  const topologyType = topology?.description?.type;
  return topologyType === "ReplicaSetWithPrimary" || topologyType === "Sharded";
};

/**
 * Run `fn(session)` inside a MongoDB transaction when the deployment
 * supports one; otherwise run it with `session = null` so callers can pass
 * the value straight into `{ session }` query options (which mongoose
 * ignores when null... actually it doesn't — callers must guard).
 *
 * Prefer `withTransaction(async (session) => ...)` at the outermost money
 * boundary. Inside, pass `session` down to every write. When the topology
 * can't do transactions the callback still runs once, atomically-ish as
 * before.
 */
export async function withTransaction(fn) {
  if (!canUseTransactions()) {
    return fn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession().catch(() => null);
  }
}

/**
 * `{ session }` option that is only added when a real session exists AND
 * transactions are usable — mirrors getOpts() in financeEngine.service.js.
 */
export const txOpts = (session) =>
  canUseTransactions() && session ? { session } : {};

export default { canUseTransactions, withTransaction, txOpts };
