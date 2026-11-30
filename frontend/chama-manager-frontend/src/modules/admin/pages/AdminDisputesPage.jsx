import { useCallback, useEffect, useState } from "react";
import { Scale, Search, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import adminService from "../services/admin.service";

const STATUSES = ["", "open", "investigating", "resolved", "dismissed"];
const STATUS_STYLE = {
  open: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
  investigating: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  resolved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  dismissed: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

export default function AdminDisputesPage() {
  const [data, setData] = useState({ disputes: [], pagination: {}, openCount: 0 });
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [notes, setNotes] = useState("");
  const [platformNotes, setPlatformNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminService.listDisputes({ status: status || undefined, q: q || undefined, page, limit: 20 }));
    } catch (e) {
      setError(e?.response?.data?.message || "Failed to load disputes.");
    } finally {
      setLoading(false);
    }
  }, [status, q, page]);

  useEffect(() => { load(); }, [load]);

  const openDetail = (d) => {
    setSelected(d);
    setNotes(d.resolutionNotes || "");
    setPlatformNotes(d.platformNotes || "");
  };

  async function act(newStatus) {
    if (!selected) return;
    const needsNotes = ["resolved", "dismissed"].includes(newStatus);
    if (needsNotes && !notes.trim() && !window.confirm(`Mark as ${newStatus} without resolution notes?`)) return;
    setBusy(true); setError(null);
    try {
      await adminService.updateDispute(selected.id, {
        status: newStatus,
        resolutionNotes: needsNotes ? notes.trim() : undefined,
        platformNotes: platformNotes.trim() || undefined,
      });
      setSelected(null);
      load();
    } catch (e) {
      setError(e?.response?.data?.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  const { disputes = [], pagination = {}, openCount = 0 } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white"><Scale className="text-indigo-600" size={24} /> Dispute Mediation</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            All member disputes across every chama. Chama officials handle day-to-day resolution — use this queue to intervene when a case is stuck or contested.
          </p>
        </div>
        {openCount > 0 && (
          <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-black text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{openCount} unresolved</span>
        )}
      </div>

      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search disputes…" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
        </div>
        <div className="flex gap-1.5">
          {STATUSES.map((s) => (
            <button key={s || "all"} onClick={() => { setStatus(s); setPage(1); }} className={`rounded-full px-3.5 py-1.5 text-xs font-black capitalize transition ${status === s ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"}`}>
              {s || "All"}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-10 text-center text-sm font-bold text-slate-400">Loading disputes…</div>
        ) : disputes.length === 0 ? (
          <div className="p-10 text-center text-sm font-bold text-slate-400">No disputes found.</div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {disputes.map((d) => (
              <li key={d.id}>
                <button onClick={() => openDetail(d)} className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-black text-slate-900 dark:text-white">{d.title}</span>
                      {d.platformReviewed && (
                        <span className="flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-black text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"><ShieldCheck size={10} /> Platform reviewed</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {d.chamaName} · {d.subjectType} · raised by {d.raisedBy} · {new Date(d.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-black capitalize ${STATUS_STYLE[d.status] || STATUS_STYLE.open}`}>{d.status}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-400">Page {pagination.page} of {pagination.totalPages} · {pagination.total} disputes</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"><ChevronLeft size={16} /></button>
              <button disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setSelected(null)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">{selected.title}</h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {selected.chamaName} · {selected.subjectType} · raised by {selected.raisedBy}{selected.againstMembership ? ` · against member ${selected.againstMembership}` : ""} · {new Date(selected.createdAt).toLocaleString()}
                </p>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-black capitalize ${STATUS_STYLE[selected.status] || STATUS_STYLE.open}`}>{selected.status}</span>
            </div>

            <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              <div className="whitespace-pre-wrap">{selected.description}</div>
            </div>

            {selected.platformReviewed && (
              <div className="mt-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-xs dark:border-indigo-900 dark:bg-indigo-950/30">
                <div className="font-black text-indigo-700 dark:text-indigo-300">Platform notes</div>
                <div className="mt-1 text-slate-600 dark:text-slate-300">{selected.platformNotes || "—"}</div>
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Resolution notes (visible to members)</label>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={3000} placeholder="Outcome and reasoning…" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Platform mediation notes (internal)</label>
                <textarea value={platformNotes} onChange={(e) => setPlatformNotes(e.target.value)} rows={2} maxLength={2000} placeholder="Internal notes on platform intervention…" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {selected.status === "open" && <button disabled={busy} onClick={() => act("investigating")} className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Mark investigating</button>}
              {selected.status === "investigating" && <button disabled={busy} onClick={() => act("resolved")} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Resolve</button>}
              {["open", "investigating"].includes(selected.status) && <button disabled={busy} onClick={() => act("dismissed")} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-black text-slate-600 dark:border-slate-600 dark:text-slate-300 disabled:opacity-50">Dismiss</button>}
              <button onClick={() => setSelected(null)} className="ml-auto rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-500 dark:border-slate-700">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
