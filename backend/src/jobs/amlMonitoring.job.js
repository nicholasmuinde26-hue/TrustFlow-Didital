/**
 * ============================================================================
 * AML TRANSACTION MONITORING JOB
 * ============================================================================
 *
 * Kenya's goAML regime expects ongoing transaction monitoring on top of
 * KYC. This sweep runs the rule set in
 * modules/compliance/transactionMonitoring.service.js over the trailing
 * window of M-Pesa money movement and files ComplianceAlert rows for
 * human review. It never files SARs itself — escalation is a compliance
 * officer's decision via /api/v1/admin/compliance.
 *
 * Interval: AML_MONITOR_INTERVAL_MS (default 6h). The sweep window is
 * AML_MONITOR_WINDOW_HOURS (default 24h) so consecutive runs overlap and
 * nothing slips between ticks; dedupe keys absorb the overlap.
 * ============================================================================
 */

import { runTransactionMonitoringSweep } from "../modules/compliance/index.js";

const INTERVAL_MS = Number(process.env.AML_MONITOR_INTERVAL_MS) || 6 * 60 * 60 * 1000;

let inProgress = false;

const runSweep = async () => {
  if (inProgress) return;
  inProgress = true;
  try {
    const result = await runTransactionMonitoringSweep();
    if (result.alertsCreated > 0) {
      console.log(`[aml-monitoring] ${result.alertsCreated} new compliance alert(s) from ${result.scanned} movement(s) across ${result.subjects} subject(s).`);
    }
  } catch (error) {
    console.error('[aml-monitoring] sweep failed:', error);
  } finally {
    inProgress = false;
  }
};

export const startAmlMonitoringJob = () => {
  console.log(`[aml-monitoring] Transaction monitoring job started (every ${INTERVAL_MS / 3_600_000}h)`);
  const bootTimer = setTimeout(() => { runSweep().catch(() => null); }, 10 * 60 * 1000);
  bootTimer.unref?.();
  const timer = setInterval(runSweep, INTERVAL_MS);
  timer.unref?.();
  return timer;
};
