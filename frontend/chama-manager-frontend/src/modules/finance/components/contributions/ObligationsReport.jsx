import React, { useState } from "react";
import { AlertTriangle, Download, FileBarChart2, Loader2 } from "lucide-react";

import contributionPlanApi from "@/modules/contribution-group/api/contributionPlan.api";
import { Card, formatDate, money } from "../FinanceUi";
import { downloadCsv } from "../../lib/proKit";

// ============================================================
// OBLIGATIONS RECONCILIATION REPORT  (treasurer / chairperson)
// ============================================================
//
// Assessed vs collected for a date window - per contribution and
// per member - with waived, reversed and open disputes kept as
// separate columns so the figures always reconcile. CSV export is
// built client-side from the same payload the table shows.
// ============================================================

const inputCls =
  "rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-500 dark:border-obsidian-border dark:bg-obsidian-raised dark:text-mist";

function TotalsStrip({ totals }) {
  const items = [
    ["Assessed", totals.assessed],
    ["Collected", totals.collected],
    ["Outstanding", totals.outstanding],
    ["Waived", totals.waived],
    ["Reversed", totals.reversed],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-obsidian-raised/50">
          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
          <p className="mt-1 font-mono text-sm font-black tabular-nums text-slate-950 dark:text-mist">{money(value)}</p>
        </div>
      ))}
    </div>
  );
}

function ReportTable({ title, head, rows, footer }) {
  return (
    <div>
      <p className="mb-2 text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">{title}</p>
      <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-obsidian-border">
        <table className="min-w-full text-[11px]">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[9px] font-black uppercase tracking-wide text-slate-400 dark:border-obsidian-border dark:bg-obsidian-raised/40">
              {head.map((h) => (
                <th key={h} className={`px-3 py-2 ${h === head[0] ? "" : "text-right"}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-slate-50 last:border-0 dark:border-obsidian-border/50">
                {r.map((cell, j) => (
                  <td key={j} className={`px-3 py-2 ${j === 0 ? "font-bold text-slate-900 dark:text-mist" : "text-right font-mono tabular-nums text-slate-600 dark:text-mist-muted"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {footer && (
            <tfoot>
              <tr className="border-t border-slate-100 bg-slate-50/60 font-black dark:border-obsidian-border dark:bg-obsidian-raised/40">
                {footer.map((cell, j) => (
                  <td key={j} className={`px-3 py-2 ${j === 0 ? "text-slate-900 dark:text-mist" : "text-right font-mono tabular-nums text-slate-900 dark:text-mist"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

export default function ObligationsReport({ chamaId, plans = [], defaultFrom = "", defaultTo = "" }) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [planId, setPlanId] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const generate = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await contributionPlanApi.getObligationsReport(chamaId, {
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(planId ? { planId } : {}),
      });
      setReport(res.data?.data || null);
    } catch (err) {
      setError(err.response?.data?.message || "Could not build the report.");
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = () => {
    if (!report) return;
    const lines = [
      ["Obligations reconciliation", report.window?.label || ""],
      ["Generated", formatDate(report.generated_at)],
      [],
      ["By contribution"],
      ["Contribution", "Obligations", "Assessed", "Collected", "Outstanding", "Waived", "Reversed", "Open disputes"],
      ...report.plans.map((p) => [p.name, p.obligations, p.assessed, p.collected, p.outstanding, p.waived, p.reversed, p.open_disputes]),
      ["Total", report.totals.obligations, report.totals.assessed, report.totals.collected, report.totals.outstanding, report.totals.waived, report.totals.reversed, report.totals.open_disputes],
      [],
      ["By member"],
      ["Member", "Obligations", "Assessed", "Collected", "Outstanding", "Waived", "Reversed", "Open disputes"],
      ...report.members.map((m) => [m.name, m.obligations, m.assessed, m.collected, m.outstanding, m.waived, m.reversed, m.open_disputes]),
      [],
      ["Confirmed payments in window"],
      ["Date", "Member", "Contribution", "Period", "Method", "Reference", "Amount"],
      ...report.payments.map((p) => [formatDate(p.paid_at), p.member, p.contribution, p.period, p.method, p.reference, p.amount]),
    ];
    downloadCsv(`obligations-report-${(report.window?.label || "export").replace(/\s+/g, "-").toLowerCase()}.csv`, lines);
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileBarChart2 size={16} className="text-emerald-600" />
          <div>
            <h3 className="text-sm font-black text-slate-950 dark:text-mist">Reconciliation report</h3>
            <p className="text-[10px] font-medium text-slate-400">
              Assessed vs collected vs outstanding — per contribution and per member.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          <span className="text-[10px] font-bold text-slate-400">to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputCls}>
            <option value="">All contributions</option>
            {plans.map((p) => (
              <option key={p.id || p._id} value={p.id || p._id}>{p.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={generate}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {loading ? <Loader2 size={13} className="animate-spin" /> : <FileBarChart2 size={13} />}
            Run report
          </button>
          {report && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 dark:border-obsidian-border dark:bg-obsidian-card dark:text-mist"
            >
              <Download size={13} />
              CSV
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
          <AlertTriangle size={12} /> {error}
        </p>
      )}

      {report && (
        <div className="mt-4 space-y-5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {report.window?.label} · generated {formatDate(report.generated_at)}
          </p>
          <TotalsStrip totals={report.totals} />

          <ReportTable
            title="By contribution"
            head={["Contribution", "Charges", "Assessed", "Collected", "Outstanding", "Waived", "Reversed", "Disputes"]}
            rows={report.plans.map((p) => [p.name, p.obligations, money(p.assessed), money(p.collected), money(p.outstanding), money(p.waived), money(p.reversed), p.open_disputes])}
            footer={["Total", report.totals.obligations, money(report.totals.assessed), money(report.totals.collected), money(report.totals.outstanding), money(report.totals.waived), money(report.totals.reversed), report.totals.open_disputes]}
          />

          <ReportTable
            title="By member"
            head={["Member", "Charges", "Assessed", "Collected", "Outstanding", "Waived", "Reversed", "Disputes"]}
            rows={report.members.map((m) => [m.name, m.obligations, money(m.assessed), money(m.collected), money(m.outstanding), money(m.waived), money(m.reversed), m.open_disputes])}
            footer={["Total", report.members.reduce((a, m) => a + m.obligations, 0), money(report.totals.assessed), money(report.totals.collected), money(report.totals.outstanding), money(report.totals.waived), money(report.totals.reversed), report.totals.open_disputes]}
          />

          {report.payments.length > 0 && (
            <ReportTable
              title={`Confirmed payments (${report.payments.length})`}
              head={["Date", "Member", "Contribution", "Period", "Method", "Reference", "Amount"]}
              rows={report.payments.slice(0, 50).map((p) => [formatDate(p.paid_at), p.member, p.contribution, p.period, p.method, p.reference, money(p.amount)])}
            />
          )}
        </div>
      )}
    </Card>
  );
}
