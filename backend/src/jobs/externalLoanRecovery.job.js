import { refreshExternalLoanDefaults, sweepAuthorizedWallets } from '../modules/externalLoans/memberDisbursement.service.js';
import { sweepExternalLoanAlerts } from '../modules/externalLoans/externalLoanAlerts.service.js';

const INTERVAL_MS = Number(process.env.EXTERNAL_LOAN_RECOVERY_INTERVAL_MS) || 24 * 60 * 60 * 1000;
let timer = null;
let inProgress = false;

export async function runExternalLoanRecoverySweep() {
  if (inProgress) return;
  inProgress = true;
  try {
    const defaults = await refreshExternalLoanDefaults();
    const walletSweeps = await sweepAuthorizedWallets();
    const alerts = await sweepExternalLoanAlerts();
    if (defaults.flagged || walletSweeps.attempted || alerts.repaymentAlerts || alerts.escalationAlerts || alerts.defaultAlerts || alerts.inspectionAlerts) {
      console.info('[external-loan-recovery] sweep complete', { defaults, walletSweeps, alerts });
    }
    return { defaults, walletSweeps, alerts };
  } catch (error) {
    console.error('[external-loan-recovery] sweep failed:', error.message);
  } finally {
    inProgress = false;
  }
}

export function startExternalLoanRecoveryJob() {
  if (timer) return timer;
  timer = setInterval(() => { runExternalLoanRecoverySweep(); }, INTERVAL_MS);
  timer.unref?.();
  const startupRun = setTimeout(() => { runExternalLoanRecoverySweep(); }, 15_000);
  startupRun.unref?.();
  return timer;
}

export function stopExternalLoanRecoveryJob() {
  if (timer) clearInterval(timer);
  timer = null;
}
