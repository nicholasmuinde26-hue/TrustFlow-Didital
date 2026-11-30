import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Gavel, Loader2, MessageSquareWarning } from "lucide-react";

import contributionPlanApi from "@/modules/contribution-group/api/contributionPlan.api";
import { Card, formatDate, money } from "../FinanceUi";

// ============================================================
// OBLIGATION DISPUTES  (treasurer / chairperson)
// ============================================================
//
// Members question a charge from their "what I owe" view; it lands
// here. Officials uphold it (charge stands), adjust it (new total
// expected, never below what was already paid) or waive it. Every
// outcome requires a note and notifies the member.
// ============================================================

const OUTCOMES = [
  { key: "upheld", label: "Uphold", hint: "The charge stands as it is." },
  { key: "adjusted", label: "Adjust", hint: "Change the expected total." },
  { key: "waived", label: "Waive", hint: "Forgive what is still owed." },
];

const STATUS_TONE = {
  open: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  upheld: "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
  adjusted: "bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
  waived: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
};

function DisputeRow({ dispute, onResolve }) {
  const ob = dispute.obligation || {};
  const outstanding = Math.max(0, Number(ob.expectedAmount || 0) - Number(ob.paidAmount || 0));
  return (
    <div className="border-b border-slate-100 px-5 py-4 last:border-0 dark:border-obsidian-border">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-black text-slate-900 dark:text-mist">
              {dispute.memberName || "Member"}
            </p>
            <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${STATUS_TONE[dispute.status] || STATUS_TONE.open}`}>
              {dispute.status}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-mist-muted">
            {ob.planName || "Contribution"}
            {ob.dueDate ? ` · due ${formatDate(ob.dueDate)}` : ""}
            {" · "}expected {money(ob.expectedAmount)}
            {Number(ob.paidAmount) > 0 ? ` · paid ${money(ob.paidAmount)}` : ""}
            {dispute.status === "open" ? ` · ${money(outstanding)} disputed` : ""}
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-slate-600 dark:text-mist-muted">
            “{dispute.reason}”
          </p>
          {dispute.details && (
            <p className="mt-0.5 text-[10px] font-medium text-slate-400">{dispute.details}</p>
          )}
          <p className="mt-1 text-[10px] font-medium text-slate-400">
            Raised {formatDate(dispute.createdAt)}
            {dispute.resolutionNote ? ` · ${dispute.resolutionNote}` : ""}
            {dispute.adjustedAmount ? ` · adjusted to ${money(dispute.adjustedAmount)}` : ""}
          </p>
        </div>
        {dispute.status === "open" && (
          <button
            type="button"
            onClick={() => onResolve(dispute)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 dark:border-obsidian-border dark:bg-obsidian-card dark:text-mist dark:hover:bg-obsidian-raised"
          >
            <Gavel size={13} />
            Resolve
          </button>
        )}
      </div>
    </div>
  );
}

function ResolveModal({ dispute, onClose, onDone }) {
  const [outcome, setOutcome] = useState("upheld");
  const [note, setNote] = useState("");
  const [adjusted, setAdjusted] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ob = dispute?.obligation || {};
  const paid = Number(ob.paidAmount || 0);

  const submit = async () => {
    setError("");
    if (note.trim().length < 3) {
      setError("Add a short note explaining the decision (the member sees it).");
      return;
    }
    if (outcome === "adjusted" && (!adjusted || Number(adjusted) < paid)) {
      setError(`Adjusted total must be at least what was already paid (${money(paid)}).`);
      return;
    }
    setBusy(true);
    try {
      await contributionPlanApi.resolveObligationDispute(dispute.chamaId, dispute.id, {
        outcome,
        resolutionNote: note.trim(),
        ...(outcome === "adjusted" ? { adjustedAmount: Number(adjusted) } : {}),
      });
      onDone();
    } catch (err) {
      setError(err.response?.data?.message || "Could not resolve the dispute.");
    } finally {
      setBusy(false);
    }
  };

  if (!dispute) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 sm:items-center" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-obsidian-border dark:bg-obsidian-card"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-black text-slate-950 dark:text-mist">Resolve dispute</h3>
        <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-mist-muted">
          {dispute.memberName || "Member"} · {ob.planName || "Contribution"} · {money(Math.max(0, Number(ob.expectedAmount || 0) - Number(ob.paidAmount || 0)))} outstanding
        </p>
        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-600 dark:bg-obsidian-raised dark:text-mist-muted">
          “{dispute.reason}”
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {OUTCOMES.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => setOutcome(o.key)}
              title={o.hint}
              className={`rounded-xl border px-2 py-2 text-[11px] font-black transition ${
                outcome === o.key
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-obsidian-border dark:text-mist-muted"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[10px] font-medium text-slate-400">
          {OUTCOMES.find((o) => o.key === outcome)?.hint}
        </p>

        {outcome === "adjusted" && (
          <label className="mt-3 block">
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">New expected total (KES)</span>
            <input
              type="number"
              min={paid}
              step="0.01"
              value={adjusted}
              onChange={(e) => setAdjusted(e.target.value)}
              placeholder={String(ob.expectedAmount ?? "")}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500 dark:border-obsidian-border dark:bg-obsidian-raised dark:text-mist"
            />
          </label>
        )}

        <label className="mt-3 block">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Decision note</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Why this outcome? The member sees this note."
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-emerald-500 dark:border-obsidian-border dark:bg-obsidian-raised dark:text-mist"
          />
        </label>

        {error && <p className="mt-2 text-[11px] font-semibold text-rose-600">{error}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-[11px] font-bold text-slate-600 dark:border-obsidian-border dark:text-mist-muted">
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Confirm decision
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ObligationDisputes({ chamaId }) {
  const [disputes, setDisputes] = useState([]);
  const [status, setStatus] = useState("open");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [resolving, setResolving] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await contributionPlanApi.listObligationDisputes(chamaId, { status });
      const list = res.data?.data?.disputes || [];
      setDisputes(list.map((d) => ({ ...d, chamaId })));
    } catch (err) {
      setNotice({ type: "error", text: err.response?.data?.message || "Could not load disputes." });
    } finally {
      setLoading(false);
    }
  }, [chamaId, status]);

  useEffect(() => {
    load();
  }, [load]);

  const openCount = disputes.filter((d) => d.status === "open").length;

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-obsidian-border">
        <div className="flex items-center gap-2">
          <MessageSquareWarning size={16} className="text-amber-600" />
          <div>
            <h3 className="text-sm font-black text-slate-950 dark:text-mist">Charge disputes</h3>
            <p className="text-[10px] font-medium text-slate-400">
              Members question a charge here; every decision is noted and notified.
            </p>
          </div>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-obsidian-raised">
          {["open", "all"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`rounded-lg px-3 py-1 text-[10px] font-black uppercase tracking-wide transition ${
                status === s
                  ? "bg-white text-slate-950 shadow-sm dark:bg-obsidian-card dark:text-mist"
                  : "text-slate-500 dark:text-mist-muted"
              }`}
            >
              {s === "open" ? `Open${openCount ? ` (${openCount})` : ""}` : "All"}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <p className={`mx-5 mt-3 flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-semibold ${
          notice.type === "error"
            ? "bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"
            : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"
        }`}>
          {notice.type === "error" ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
          {notice.text}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        </div>
      ) : disputes.length === 0 ? (
        <p className="flex items-center justify-center gap-2 px-6 py-8 text-xs font-semibold text-slate-400">
          <CheckCircle2 size={14} className="text-emerald-500" />
          {status === "open" ? "No open disputes — every charge is accepted." : "No disputes yet."}
        </p>
      ) : (
        <div>
          {disputes.map((d) => (
            <DisputeRow key={d.id} dispute={d} onResolve={setResolving} />
          ))}
        </div>
      )}

      <ResolveModal
        dispute={resolving}
        onClose={() => setResolving(null)}
        onDone={() => {
          setResolving(null);
          setNotice({ type: "success", text: "Dispute resolved — the member has been notified." });
          window.dispatchEvent(new Event("finance:updated"));
          load();
        }}
      />
    </Card>
  );
}
