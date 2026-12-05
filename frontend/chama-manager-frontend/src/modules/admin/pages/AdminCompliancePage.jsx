import { useCallback, useEffect, useState } from "react";
import { ShieldAlert, FileWarning, Database, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import adminService from "../services/admin.service";

const TABS = [
  { id: "alerts", label: "Monitoring alerts", icon: ShieldAlert },
  { id: "sars", label: "SAR reports", icon: FileWarning },
  { id: "breaches", label: "Data breaches (ODPC)", icon: Database },
];

const ALERT_STATUS = ["", "open", "investigating", "escalated", "cleared", "closed"];
const SAR_STATUS = ["", "draft", "submitted", "acknowledged", "closed"];
const BREACH_STATUS = ["", "open", "contained", "notified", "closed"];

const PILL = {
  open: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
  investigating: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  escalated: "bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
  cleared: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  closed: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
  draft: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
  submitted: "bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300",
  acknowledged: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300",
  contained: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  notified: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
};

const SEVERITY_PILL = {
  low: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  medium: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  high: "bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300",
  critical: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
};

const Pill = ({ value, map = PILL }) => (
  <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-black capitalize ${map[value] || PILL.open}`}>{value}</span>
);

const Field = ({ label, children }) => (
  <label className="block">
    <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</span>
    <div className="mt-1">{children}</div>
  </label>
);

const inputCls = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
const btn = "rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white transition hover:bg-indigo-700 disabled:opacity-40";
const btnGhost = "rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-black text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800";

export default function AdminCompliancePage() {
  const [tab, setTab] = useState("alerts");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, byStatus: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [showBreachForm, setShowBreachForm] = useState(false);
  const [breachForm, setBreachForm] = useState({ title: "", description: "", affected_count: 0, affected_scope: "", data_categories: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "alerts") setData(await adminService.listComplianceAlerts({ status: status || undefined, page, limit: 25 }));
      else if (tab === "sars") setData(await adminService.listSars({ status: status || undefined, page, limit: 25 }));
      else setData(await adminService.listBreaches({ status: status || undefined, page, limit: 25 }));
    } catch (e) {
      setError(e?.response?.data?.message || "Failed to load compliance data.");
    } finally {
      setLoading(false);
    }
  }, [tab, status, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setStatus(""); setPage(1); setSelected(null); }, [tab]);

  const openAlert = async (a) => {
    setSelected({ kind: "alert", item: a });
    setNotes(a.resolution_notes || "");
    try { setDetail(await adminService.getComplianceAlert(a._id)); } catch { setDetail(a); }
  };
  const openSar = (s) => { setSelected({ kind: "sar", item: s }); setNotes(s.closure_notes || ""); setDetail(s); };
  const openBreach = (b) => { setSelected({ kind: "breach", item: b }); setNotes(b.containment_notes || ""); setDetail(b); };

  const act = async (fn) => {
    setBusy(true); setError(null);
    try { await fn(); setSelected(null); load(); }
    catch (e) { setError(e?.response?.data?.message || "Action failed."); }
    finally { setBusy(false); }
  };

  const totalPages = Math.max(1, Math.ceil((data.total || 0) / 25));
  const statusOptions = tab === "alerts" ? ALERT_STATUS : tab === "sars" ? SAR_STATUS : BREACH_STATUS;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white"><ShieldAlert className="text-indigo-600" size={24} /> Compliance</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Kenya AML monitoring, SAR filings to the FIU, and the ODPC data-breach register. Monitoring alerts are triaged here — nothing is filed automatically.
        </p>
      </div>

      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}
      {tab === "breaches" && (data.overdueUnnotified || 0) > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          {data.overdueUnnotified} breach(es) past the 72-hour ODPC notification deadline and not yet marked notified.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-black transition ${tab === t.id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"}`}>
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
        <div className="ml-auto flex items-center gap-2">
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-white">
            {statusOptions.map((s) => <option key={s || "all"} value={s}>{s ? s[0].toUpperCase() + s.slice(1) : "All statuses"}</option>)}
          </select>
          {tab === "breaches" && (
            <button onClick={() => setShowBreachForm((v) => !v)} className={btn}><Plus size={14} className="mr-1 inline" /> Record breach</button>
          )}
        </div>
      </div>

      {showBreachForm && tab === "breaches" && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">Record a data breach</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">The ODPC must be notified within 72 hours of discovery — the deadline is computed automatically.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Title"><input className={inputCls} value={breachForm.title} onChange={(e) => setBreachForm({ ...breachForm, title: e.target.value })} placeholder="e.g. Member phone list exposed via export bug" /></Field>
            <Field label="Affected count"><input type="number" min="0" className={inputCls} value={breachForm.affected_count} onChange={(e) => setBreachForm({ ...breachForm, affected_count: e.target.value })} /></Field>
            <Field label="Affected scope"><input className={inputCls} value={breachForm.affected_scope} onChange={(e) => setBreachForm({ ...breachForm, affected_scope: e.target.value })} placeholder="e.g. All members of 3 chamas" /></Field>
            <Field label="Data categories (comma separated)"><input className={inputCls} value={breachForm.data_categories} onChange={(e) => setBreachForm({ ...breachForm, data_categories: e.target.value })} placeholder="phone, id_number, financial" /></Field>
          </div>
          <Field label="Description"><textarea rows={3} className={inputCls} value={breachForm.description} onChange={(e) => setBreachForm({ ...breachForm, description: e.target.value })} /></Field>
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={() => setShowBreachForm(false)} className={btnGhost}>Cancel</button>
            <button disabled={!breachForm.title.trim() || busy} className={btn} onClick={() => act(async () => {
              await adminService.createBreach({
                ...breachForm,
                affected_count: Number(breachForm.affected_count) || 0,
                data_categories: breachForm.data_categories.split(",").map((s) => s.trim()).filter(Boolean),
              });
              setShowBreachForm(false);
              setBreachForm({ title: "", description: "", affected_count: 0, affected_scope: "", data_categories: "" });
            })}>Save breach</button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-10 text-center text-sm font-bold text-slate-400">Loading…</div>
        ) : (data.items || []).length === 0 ? (
          <div className="p-10 text-center text-sm font-bold text-slate-400">Nothing here.</div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data.items || []).map((item) => (
              <li key={item._id}>
                <button onClick={() => (tab === "alerts" ? openAlert(item) : tab === "sars" ? openSar(item) : openBreach(item))}
                  className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-black text-slate-900 dark:text-white">
                        {tab === "alerts" ? item.title : tab === "sars" ? `${item.sar_reference} — ${item.subject_name || item.subject_phone || "unknown subject"}` : item.title}
                      </span>
                      {tab === "alerts" && <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${SEVERITY_PILL[item.severity] || SEVERITY_PILL.medium}`}>{item.severity}</span>}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {tab === "alerts" && `${item.alert_type?.replaceAll("_", " ")} · ${item.subject_name || item.subject_id} · ${new Date(item.createdAt).toLocaleDateString()}`}
                      {tab === "sars" && `${item.status} · prepared ${new Date(item.createdAt).toLocaleDateString()}${item.external_reference ? ` · ref ${item.external_reference}` : ""}`}
                      {tab === "breaches" && `${item.affected_count} affected · deadline ${new Date(item.notification_deadline).toLocaleString()}${item.odpc_notified_at ? ` · ODPC notified ${new Date(item.odpc_notified_at).toLocaleDateString()}` : ""}`}
                    </div>
                  </div>
                  <Pill value={item.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-400">Page {page} of {totalPages} · {data.total} records</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"><ChevronLeft size={16} /></button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>

      {/* ============ DETAIL DRAWER ============ */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setSelected(null)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            {selected.kind === "alert" && (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">{detail?.title || selected.item.title}</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {detail?.alert_type?.replaceAll("_", " ")} · {detail?.subject_name || detail?.subject_id} · {detail?.createdAt ? new Date(detail.createdAt).toLocaleString() : ""}
                    </p>
                  </div>
                  <div className="flex gap-2"><span className={`rounded-full px-3 py-1 text-[11px] font-black capitalize ${SEVERITY_PILL[detail?.severity] || SEVERITY_PILL.medium}`}>{detail?.severity}</span><Pill value={detail?.status || selected.item.status} /></div>
                </div>
                <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">{detail?.description}</p>
                {(detail?.evidence || []).length > 0 && (
                  <div className="mt-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                    <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">Evidence ({detail.evidence.length})</div>
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">
                      {detail.evidence.slice(0, 30).map((e, i) => (
                        <li key={i} className="font-mono">{e.direction === "in" ? "↓" : "↑"} KES {Number(e.amount || 0).toLocaleString()} · {e.reference || e.id}{e.at ? ` · ${new Date(e.at).toLocaleString()}` : ""}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="mt-4">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Resolution notes</label>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  {["investigating", "cleared", "closed"].map((s) => (
                    <button key={s} disabled={busy} onClick={() => act(() => adminService.updateComplianceAlert(selected.item._id, { status: s, resolution_notes: notes.trim() || undefined }))}
                      className={s === "cleared" ? btn : btnGhost}>{s[0].toUpperCase() + s.slice(1)}</button>
                  ))}
                  <button disabled={busy} onClick={() => act(async () => {
                    const sar = await adminService.createSar({ alert_ids: [selected.item._id], grounds: notes.trim() });
                    window.alert(`SAR draft ${sar.sar_reference} created — review and file on goAML.`);
                  })} className={btn}>Escalate to SAR</button>
                </div>
              </>
            )}

            {selected.kind === "sar" && (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">{detail?.sar_reference || selected.item.sar_reference}</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail?.subject_name || ""} {detail?.subject_phone ? `· ${detail.subject_phone}` : ""} · {detail?.transaction_refs?.length || 0} transaction ref(s)</p>
                  </div>
                  <Pill value={detail?.status || selected.item.status} />
                </div>
                <div className="mt-4 space-y-3">
                  <Field label="Grounds"><textarea rows={3} defaultValue={detail?.grounds || ""} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" id="sar-grounds" /></Field>
                  <Field label="Narrative (as filed on goAML)"><textarea rows={4} defaultValue={detail?.narrative || ""} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" id="sar-narrative" /></Field>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  {detail?.status === "draft" && (
                    <button disabled={busy} className={btn} onClick={() => act(() => adminService.updateSar(selected.item._id, {
                      status: "submitted",
                      grounds: document.getElementById("sar-grounds")?.value,
                      narrative: document.getElementById("sar-narrative")?.value,
                      external_reference: window.prompt("goAML reference number (optional):") || undefined,
                    }))}>Mark submitted to FIU</button>
                  )}
                  {detail?.status === "submitted" && (
                    <button disabled={busy} className={btn} onClick={() => act(() => adminService.updateSar(selected.item._id, { status: "acknowledged" }))}>Mark acknowledged</button>
                  )}
                  {["submitted", "acknowledged"].includes(detail?.status) && (
                    <button disabled={busy} className={btnGhost} onClick={() => act(() => adminService.updateSar(selected.item._id, { status: "closed", closure_notes: notes.trim() || undefined }))}>Close</button>
                  )}
                </div>
                <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">Filing on goAML is done by the compliance officer on the FIU portal — this record tracks the report and its reference.</p>
              </>
            )}

            {selected.kind === "breach" && (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">{detail?.title || selected.item.title}</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Discovered {detail?.discovered_at ? new Date(detail.discovered_at).toLocaleString() : ""} · ODPC deadline {detail?.notification_deadline ? new Date(detail.notification_deadline).toLocaleString() : ""}
                    </p>
                  </div>
                  <Pill value={detail?.status || selected.item.status} />
                </div>
                <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">{detail?.description}</p>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><span className="font-black">Affected</span><br />{detail?.affected_count} ({detail?.affected_scope || "unspecified scope"})</div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><span className="font-black">Data</span><br />{(detail?.data_categories || []).join(", ") || "—"}</div>
                </div>
                {!detail?.odpc_notified_at && (
                  <button disabled={busy} className={`${btn} mt-4`} onClick={() => act(() => adminService.updateBreach(selected.item._id, {
                    odpc_notified: true,
                    odpc_reference: window.prompt("ODPC notification reference (optional):") || "",
                  }))}>Mark ODPC notified</button>
                )}
                {detail?.odpc_notified_at && <p className="mt-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">ODPC notified {new Date(detail.odpc_notified_at).toLocaleString()}{detail.odpc_reference ? ` · ref ${detail.odpc_reference}` : ""}</p>}
                <div className="mt-4">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Containment notes</label>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                </div>
                <div className="mt-4 flex gap-2">
                  <button disabled={busy} className={btnGhost} onClick={() => act(() => adminService.updateBreach(selected.item._id, { status: "contained", containment_notes: notes.trim() || undefined }))}>Mark contained</button>
                  <button disabled={busy} className={btn} onClick={() => act(() => adminService.updateBreach(selected.item._id, { status: "closed", closure_notes: notes.trim() || undefined }))}>Close</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
