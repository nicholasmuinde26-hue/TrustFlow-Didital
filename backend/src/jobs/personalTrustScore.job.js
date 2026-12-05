/**
 * ============================================================================
 * PERSONAL TRUST SCORE JOB
 * ============================================================================
 * Nightly sweep that recomputes PersonalTrustScore for every user with
 * Personal Space activity (entries, goals, obligations or debts). Keeps
 * the stored snapshot fresh so GET /personal/trust-score is a cheap read;
 * on-demand recompute stays available (rate-limited) for eager users.
 *
 * Failures are logged per user and never abort the sweep — one bad record
 * must not stall everyone else's nightly refresh.
 * ============================================================================
 */

import PersonalEntry from '../models/PersonalEntry.js';
import PersonalGoal from '../models/PersonalGoal.js';
import PersonalObligation from '../models/PersonalObligation.js';
import PersonalDebt from '../models/PersonalDebt.js';
import PersonalTrustScore from '../models/PersonalTrustScore.js';
import { computePersonalTrustScore } from '../modules/personal/personal.trust.service.js';

const SWEEP_INTERVAL_MS = Number(process.env.PERSONAL_TRUST_SCORE_INTERVAL_MS) || 24 * 60 * 60 * 1000; // nightly
const BATCH_SIZE = Number(process.env.PERSONAL_TRUST_SCORE_BATCH_SIZE) || 500;

let sweepInProgress = false;

const candidateUserIds = async () => {
  const [entries, goals, obligations, debts] = await Promise.all([
    PersonalEntry.distinct('userId'),
    PersonalGoal.distinct('userId'),
    PersonalObligation.distinct('userId'),
    PersonalDebt.distinct('userId'),
  ]);
  return [...new Set([...entries, ...goals, ...obligations, ...debts].map(String))];
};

const sweepPersonalTrustScores = async () => {
  if (sweepInProgress) return;
  sweepInProgress = true;
  try {
    const userIds = await candidateUserIds();
    // Only recompute docs that exist or are due — brand-new activity shows
    // up on the user's first read anyway (getPersonalTrustScore computes
    // on demand), so the nightly job refreshes known scorers plus anyone
    // whose last compute is >24h old.
    const staleBefore = new Date(Date.now() - 20 * 60 * 60 * 1000);
    const existing = await PersonalTrustScore.find({
      $or: [
        { userId: { $in: userIds } },
        { computedAt: { $lt: staleBefore } },
      ],
    }).select('userId').limit(BATCH_SIZE).lean();

    const targets = new Set(existing.map((d) => String(d.userId)));
    for (const id of userIds.slice(0, BATCH_SIZE)) targets.add(id);

    let computed = 0;
    for (const userId of targets) {
      try {
        await computePersonalTrustScore(userId);
        computed += 1;
      } catch (err) {
        console.error(`[personal-trust] score failed for user ${userId}:`, err.message);
      }
    }
    if (computed) console.log(`[personal-trust] Recomputed ${computed} trust scores`);
  } catch (error) {
    console.error('[personal-trust] Sweep failed:', error.message);
  } finally {
    sweepInProgress = false;
  }
};

export const startPersonalTrustScoreJob = () => {
  console.log(`[personal-trust] Trust score job started (every ${SWEEP_INTERVAL_MS / 3600000}h)`);
  const run = () => { sweepPersonalTrustScores(); };
  const timer = setInterval(run, SWEEP_INTERVAL_MS);
  timer.unref?.();
  return timer;
};

export { sweepPersonalTrustScores };
