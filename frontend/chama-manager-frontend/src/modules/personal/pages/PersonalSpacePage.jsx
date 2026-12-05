import { useCallback, useEffect, useState } from "react";
import api from "@/app/services/api";
import {
  Wallet2, TrendingUp, TrendingDown, CalendarClock, Target,
  Plus, Trash2, CheckCircle2, Download, PiggyBank, AlertCircle,
  ShieldCheck, Share2, Link2Off, Copy,
} from "lucide-react";
import { personalTrustApi } from "../api/personalTrust.api";
import { useNavigate } from "react-router-dom";

const unwrap = (res) => res.data?.data ?? res.data;

const fmt = (n, currency = "KES") =>
  `${currency} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const ENTRY_CATEGORIES = {
  income: ["salary", "business", "casual", "gift", "refund", "other_income"],
  expense: ["food", "transport", "rent", "utilities", "school_fees", "health", "loan_repayment", "debt_payment", "shopping", "entertainment", "savings", "other"],
};
const SOURCES = ["cash", "mpesa", "bank", "card", "other"];
const GOAL_TYPES = ["emergency_fund", "school_fees", "rent", "business_capital", "land", "general", "custom"];
const OBLIGATION_CATEGORIES = ["rent", "utilities", "school_fees", "loan_repayment", "insurance", "subscription", "transport", "medical", "other"];

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "entries", label: "Money in / out" },
  { id: "goals", label: "Goals" },
  { id: "bills", label: "Bills" },
  { id: "calendar", label: "Calendar" },
  { id: "budgets", label: "Budgets" },
  { id: "debts", label: "Debts" },
];

const inputCls = "w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
const labelCls = "text-[11px] font-black uppercase tracking-wider text-slate-500";

function StatCard({ icon: Icon, label, value, sub, tone = "slate" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    green: "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300",
    red: "bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300",
    violet: "bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300",
  };
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2">
        <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${tones[tone]}`}><Icon size={16} /></div>
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">{label}</span>
      </div>
      <div className="mt-2 text-xl font-black text-slate-900 dark:text-white">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

export default function PersonalSpacePage() {
  const [tab, setTab] = useState("overview");
  const [summary, setSummary] = useState(null);
  const [entries, setEntries] = useState([]);
  const [goals, setGoals] = useState([]);
  const [obligations, setObligations] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [debts, setDebts] = useState([]);
  const [debtsWithMe, setDebtsWithMe] = useState([]);
  const [calendar, setCalendar] = useState({ month: "", events: [] });
  const [insights, setInsights] = useState({ insights: [], disclaimer: "" });
  const [space, setSpace] = useState(null);
  const [calMonth, setCalMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [showBillForm, setShowBillForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [s, e, g, o, b, d, dm, cal, ins, sp] = await Promise.all([
        api.get("/personal/summary"),
        api.get("/personal/entries", { params: { limit: 100 } }),
        api.get("/personal/goals"),
        api.get("/personal/obligations", { params: { upcoming: true } }),
        api.get("/personal/budgets"),
        api.get("/personal/debts"),
        api.get("/personal/debts-with-me"),
        api.get("/personal/calendar", { params: { month: calMonth } }),
        api.get("/personal/insights"),
        api.get("/personal/space"),
      ]);
      setSummary(unwrap(s));
      setEntries(unwrap(e).entries || []);
      setGoals(unwrap(g) || []);
      setObligations(unwrap(o) || []);
      setBudgets(unwrap(b) || []);
      setDebts(unwrap(d) || []);
      setDebtsWithMe(unwrap(dm) || []);
      setCalendar(unwrap(cal) || { month: "", events: [] });
      setInsights(unwrap(ins) || { insights: [], disclaimer: "" });
      setSpace(unwrap(sp));
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load Personal Space");
    } finally {
      setLoading(false);
    }
  }, [calMonth]);

  useEffect(() => { load(); }, [load]);

  const refresh = () => load();

  async function exportCsv() {
    try {
      const { data } = await api.get("/personal/entries-export.csv", { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([data], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url; a.download = "personal-entries.csv"; a.click();
      URL.revokeObjectURL(url);
    } catch { setError("Export failed"); }
  }

  if (loading) return <div className="p-10 text-center text-sm font-bold text-slate-400">Loading your Personal Space…</div>;
  if (error) return <div className="mx-auto max-w-2xl p-10"><div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700"><AlertCircle size={16} /> {error}</div></div>;

  const currency = summary?.currency || "KES";

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
            <Wallet2 className="text-violet-600" size={26} /> Personal Space
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Your private financial records — separate from every workspace.
          </p>
        </div>
        <button onClick={exportCsv} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:text-slate-300">
          <Download size={14} /> Export CSV
        </button>
      </div>

      {/* Onboarding — skippable 4-question setup */}
      {space && !space.onboarding?.completedAt && <OnboardingCard space={space} onDone={load} />}

      {/* Disclaimer */}
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11px] font-semibold text-amber-700 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
        {summary?.disclaimer}
      </div>

      {/* Personal trust score — the solo-user credit signal */}
      <TrustScoreCard />

      {/* Verification ladder — accountable identity, not legal ID */}
      <VerificationCard />

      {/* Guardian consent — Junior accounts only (or anyone with links) */}
      <GuardianCard />

      {/* Solo→group bridge nudge (server caps at one per week) */}
      <NudgeBanner />

      {/* Stat cards — wallet (verified, platform-held) shown separately from recorded figures */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard icon={Wallet2} label="Your wallet" value={fmt(summary?.wallet?.availableBalance, currency)} sub="Held by VeriCircle · verified" tone="violet" />
        <StatCard icon={Wallet2} label="Recorded net" value={fmt(summary?.recorded?.net, currency)} sub="All recorded income − expenses" tone="slate" />
        <StatCard icon={TrendingUp} label="Income this month" value={fmt(summary?.recorded?.monthIncome, currency)} tone="green" />
        <StatCard icon={TrendingDown} label="Expenses this month" value={fmt(summary?.recorded?.monthExpense, currency)} tone="red" />
        <StatCard icon={PiggyBank} label="Available to spend" value={fmt(summary?.availableToSpend, currency)} sub={`After ${fmt(summary?.obligations?.unpaidTotal, currency)} in unpaid bills`} tone="slate" />
      </div>

      {/* Recorded-by-source breakdown */}
      {summary?.recorded?.bySource?.some((s) => s.income || s.expense) && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400">Where your recorded money is</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {summary.recorded.bySource.filter((s) => s.income || s.expense).map((s) => (
              <div key={s.source} className="rounded-xl bg-slate-50 p-3 text-center dark:bg-slate-800/60">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{s.source}</div>
                <div className={`mt-1 text-sm font-black ${s.net >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {fmt(s.net, currency)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/60">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-black transition ${tab === t.id ? "bg-white text-violet-700 shadow-sm dark:bg-slate-900 dark:text-violet-300" : "text-slate-500 hover:text-slate-700 dark:text-slate-400"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && <OverviewTab summary={summary} insights={insights} currency={currency} onGo={setTab} />}
      {tab === "entries" && <EntriesTab entries={entries} goals={goals} currency={currency} showForm={showEntryForm} setShowForm={setShowEntryForm} onChanged={refresh} />}
      {tab === "goals" && <GoalsTab goals={goals} currency={currency} showForm={showGoalForm} setShowForm={setShowGoalForm} onChanged={refresh} />}
      {tab === "bills" && <BillsTab obligations={obligations} currency={currency} showForm={showBillForm} setShowForm={setShowBillForm} onChanged={refresh} />}
      {tab === "calendar" && <CalendarTab calendar={calendar} month={calMonth} setMonth={setCalMonth} currency={currency} />}
      {tab === "budgets" && <BudgetsTab budgets={budgets} currency={currency} onChanged={refresh} />}
      {tab === "debts" && <DebtsTab debts={debts} debtsWithMe={debtsWithMe} currency={currency} onChanged={refresh} />}
    </div>
  );
}

// ===================== TRUST SCORE =====================
const TRUST_CHECKLIST_LABELS = {
  days_60: "Keep recording for 60 days",
  events_10: "Log at least 10 bills, goals, entries or debts",
};

function TrustScoreCard() {
  const [doc, setDoc] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await personalTrustApi.get();
      setDoc(unwrap(res));
    } catch { /* score is optional — never block the page */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!doc) return null;

  const shareUrl = doc.shareToken ? `${window.location.origin}/personal-trust/${doc.shareToken}` : null;
  const liveShare = shareUrl && doc.shareExpiresAt && new Date(doc.shareExpiresAt) > new Date();

  async function act(fn) {
    setBusy(true); setErr(null);
    try { await fn(); await load(); } catch (e) { setErr(e?.response?.data?.message || "Action failed"); }
    finally { setBusy(false); }
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { setErr("Could not copy — select the link manually"); }
  }

  return (
    <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4 shadow-sm dark:border-violet-900 dark:from-violet-950/30 dark:to-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="text-sm font-black text-slate-900 dark:text-white">Personal Trust Score</div>
            <div className="text-[11px] text-slate-500">
              {doc.status === "ready"
                ? <>Grade <span className="font-black text-violet-700 dark:text-violet-300">{doc.grade}</span> · {doc.score}/100 · {doc.overallTier === "self" ? "self-reported evidence" : `${doc.overallTier} evidence`}{doc.evidenceCapped ? " · grade capped" : ""}</>
                : "Building — finish the checklist to unlock your score"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {doc.status === "ready" && !liveShare && (
            <button disabled={busy} onClick={() => act(() => personalTrustApi.share())}
              className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-black text-white hover:bg-violet-700 disabled:opacity-50">
              <Share2 size={13} /> Share score
            </button>
          )}
          {liveShare && (
            <>
              <button onClick={copyLink}
                className="flex items-center gap-1.5 rounded-xl border border-violet-300 px-3.5 py-2 text-xs font-black text-violet-700 hover:bg-violet-50 dark:border-violet-800 dark:text-violet-300">
                <Copy size={13} /> {copied ? "Copied!" : "Copy link"}
              </button>
              <button disabled={busy} onClick={() => act(() => personalTrustApi.revoke())}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700">
                <Link2Off size={13} /> Revoke
              </button>
            </>
          )}
        </div>
      </div>

      {liveShare && (
        <div className="mt-3 break-all rounded-xl bg-white/70 px-3 py-2 font-mono text-[11px] text-slate-500 dark:bg-slate-800/60">
          {shareUrl}
          <span className="ml-2 font-sans font-semibold text-slate-400">
            expires {new Date(doc.shareExpiresAt).toLocaleDateString()}
          </span>
        </div>
      )}

      {doc.status === "building" && (
        <ul className="mt-3 space-y-1">
          {(doc.checklist || []).map((c) => (
            <li key={c} className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              {TRUST_CHECKLIST_LABELS[c] || c}
            </li>
          ))}
        </ul>
      )}

      {err && <p className="mt-2 text-[11px] font-bold text-rose-600">{err}</p>}
      <p className="mt-3 text-[10px] leading-relaxed text-slate-400">
        Built from your bills, savings streaks, IOUs and record-keeping. Shared links show grade and
        components only — never your transactions. A record of behaviour, not a loan decision.
      </p>
    </div>
  );
}

// ===================== GROUP BRIDGE NUDGE =====================
function NudgeBanner() {
  const navigate = useNavigate();
  const [nudge, setNudge] = useState(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    api.get("/personal/suggestions")
      .then((res) => setNudge(unwrap(res)?.nudges?.[0] || null))
      .catch(() => {});
  }, []);

  if (!nudge || hidden) return null;

  const act = (path) => api.post(path).catch(() => {});

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-900 dark:bg-emerald-950/30">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-black text-slate-900 dark:text-white">{nudge.title}</div>
        <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{nudge.body}</div>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => { act(`/personal/suggestions/${nudge.key}/click`); navigate(nudge.ctaRoute); }}
          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700">
          {nudge.ctaLabel}
        </button>
        <button
          onClick={() => { act(`/personal/suggestions/${nudge.key}/dismiss`); setHidden(true); }}
          className="rounded-xl px-3 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400">
          Not now
        </button>
      </div>
    </div>
  );
}

// ===================== VERIFICATION LADDER =====================
// Person-level accountable identity (L0 phone → L4 registry ID).
// Framed as unlocks, never "KYC" — below L4 nothing proves legal identity.
function VerificationCard() {
  const [v, setV] = useState(null);
  const [idOpen, setIdOpen] = useState(false);
  const [idNumber, setIdNumber] = useState("");
  const [consent, setConsent] = useState(false);
  const [idBusy, setIdBusy] = useState(false);
  const [idNote, setIdNote] = useState("");

  const load = useCallback(() => {
    api.get("/me/verification")
      .then((res) => setV(unwrap(res)))
      .catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!v) return null;

  const isAdult = v.ageBand !== "minor";
  const idStatus = v.identity?.status || "none";
  const canStartId = isAdult && idStatus !== "verified";

  const startIdCheck = async () => {
    setIdBusy(true); setIdNote("");
    try {
      const res = await api.post("/me/verification/identity/start", { idNumber: idNumber.trim(), consent });
      const data = unwrap(res);
      setIdNote(data?.message || "Done");
      setIdOpen(false); setIdNumber(""); setConsent(false);
      load();
    } catch (e) {
      setIdNote(e?.response?.data?.message || "Could not start the ID check");
    } finally {
      setIdBusy(false);
    }
  };

  if (!v) return null;

  const steps = v.nextSteps || [];
  const signals = [
    ["Phone", v.signals?.phoneVerified],
    ["Device", v.signals?.deviceBound],
    ["Vouched", v.workspaceVouched],
    ["ID", v.identity?.status === "verified"],
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400">Your verification level</h3>
          <div className="mt-1 flex items-center gap-2">
            <span className="rounded-lg bg-violet-100 px-2.5 py-1 text-sm font-black text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
              {v.levelKey} · {v.levelLabel}
            </span>
            {v.ageBand === "minor" && (
              <span className="rounded-lg bg-sky-100 px-2.5 py-1 text-[11px] font-black text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                Junior account
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-3 text-[11px] font-bold">
          {signals.map(([label, on]) => (
            <span key={label} className={on ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}>
              {label} {on ? "✓" : "·"}
            </span>
          ))}
        </div>
      </div>

      {v.signals?.simSwapStatus === "swapped" && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          A recent SIM change was detected on this number. Sensitive actions may ask for extra verification — if this wasn't you, secure your account.
        </div>
      )}

      {v.unlocks?.length > 0 && (
        <div className="mt-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          Unlocks: {v.unlocks.join(" · ")}
        </div>
      )}

      {steps.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {steps.map((s) => (
            <li key={s.key} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              {s.label}
              <span className="text-slate-400">→ {s.unlocks}</span>
            </li>
          ))}
        </ul>
      )}

      {v.limits?.junior && (
        <div className="mt-3 rounded-xl bg-sky-50 px-3 py-2 text-[11px] font-semibold text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          Junior accounts can use Personal Space and goals. Loans, payouts, official roles and ID checks unlock at 18+ with guardian consent.
        </div>
      )}

      {/* ID step-up — only when the account is adult and not yet verified.
          The raw number is never stored; only its hash + provider result. */}
      {canStartId && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          {idStatus !== "none" && (
            <div className="mb-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              ID check: <span className="capitalize">{idStatus.replace("_", " ")}</span>
              {v.identity?.failReason ? ` — ${v.identity.failReason}` : ""}
            </div>
          )}
          {!idOpen ? (
            <button onClick={() => setIdOpen(true)} className="text-[11px] font-black text-violet-600 hover:underline dark:text-violet-300">
              Verify ID (only when an action needs it)
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                We check your Kenyan ID (8 digits, or 9 for Maisha Namba) against the registry.
                Your number is not stored — only a one-way hash used to detect duplicate accounts.
                A selfie is only requested if risk requires it.
              </p>
              <input
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value.replace(/\D/g, "").slice(0, 9))}
                inputMode="numeric"
                placeholder="ID number"
                className={inputCls}
              />
              <label className="flex items-start gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
                I consent to this ID check and understand it verifies my legal identity.
              </label>
              <div className="flex gap-2">
                <button
                  onClick={startIdCheck}
                  disabled={idBusy || !consent || !/^\d{8}(\d)?$/.test(idNumber)}
                  className="rounded-xl bg-violet-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40"
                >
                  {idBusy ? "Checking…" : "Start check"}
                </button>
                <button onClick={() => setIdOpen(false)} className="rounded-xl px-3 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                  Cancel
                </button>
              </div>
            </div>
          )}
          {idNote && <div className="mt-2 text-[11px] font-bold text-violet-700 dark:text-violet-300">{idNote}</div>}
        </div>
      )}

      <div className="mt-3 text-[10px] font-semibold text-slate-400">{v.disclaimer}</div>
    </div>
  );
}

// ===================== GUARDIAN CONSENT =====================
// Junior (under-18) accounts link a verified adult guardian. The minor
// invites by phone; the guardian approves with an OTP sent to their own
// number. Guardians see monthly totals only — never transaction lines.
function GuardianCard() {
  const [links, setLinks] = useState(null);
  const [isMinor, setIsMinor] = useState(false);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [consentFor, setConsentFor] = useState(null);
  const [activity, setActivity] = useState({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(() => {
    api.get("/me/guardian/links")
      .then((res) => setLinks(unwrap(res)))
      .catch(() => setLinks({ asMinor: [], asGuardian: [] }));
    api.get("/me/verification")
      .then((res) => setIsMinor(unwrap(res)?.ageBand === "minor"))
      .catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!links) return null;
  const asMinor = links.asMinor || [];
  const asGuardian = links.asGuardian || [];
  const liveMinor = asMinor.find((l) => l.status === "active");
  const pendingMinor = asMinor.find((l) => l.status === "pending");
  const pendingGuardian = asGuardian.filter((l) => l.status === "pending");
  const liveGuardian = asGuardian.filter((l) => l.status === "active");
  const show = isMinor || asMinor.length > 0 || asGuardian.length > 0;
  if (!show) return null;

  const run = async (fn) => {
    setBusy(true); setNote("");
    try { await fn(); load(); }
    catch (e) { setNote(e?.response?.data?.message || "Something went wrong"); }
    finally { setBusy(false); }
  };

  const invite = () => run(async () => {
    const res = await api.post("/me/guardian/invite", { guardianPhone: phone });
    setNote(unwrap(res)?.message || "Invite sent");
    setPhone("");
  });

  const consent = (link) => run(async () => {
    await api.post("/me/guardian/consent", { linkId: link._id, otpCode: otp });
    setNote("Guardian approved — welcome aboard.");
    setConsentFor(null); setOtp("");
  });

  const revoke = (link) => run(async () => {
    await api.post(`/me/guardian/links/${link._id}/revoke`);
    setNote("Link revoked.");
  });

  const viewActivity = (link) => {
    if (activity[link._id]) { setActivity((a) => ({ ...a, [link._id]: null })); return; }
    api.get(`/me/guardian/links/${link._id}/activity`)
      .then((res) => setActivity((a) => ({ ...a, [link._id]: unwrap(res) })))
      .catch(() => setNote("Could not load activity"));
  };

  const linkRow = (l, side) => (
    <div key={l._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
        {side === "minor" ? `Guardian: ${l.otherName}` : `Junior: ${l.otherName}`}
        <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${l.status === "active" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"}`}>
          {l.status}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {side === "guardian" && l.status === "active" && (
          <button onClick={() => viewActivity(l)} className="text-[11px] font-bold text-violet-600 hover:underline dark:text-violet-300">
            {activity[l._id] ? "Hide totals" : "This month"}
          </button>
        )}
        {side === "guardian" && l.status === "pending" && (
          <button onClick={() => setConsentFor(consentFor?._id === l._id ? null : l)} className="text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400">
            Approve
          </button>
        )}
        <button onClick={() => revoke(l)} disabled={busy} className="text-[11px] font-bold text-rose-500 hover:underline dark:text-rose-400">
          Revoke
        </button>
      </div>
      {side === "guardian" && l.status === "pending" && consentFor?._id === l._id && (
        <div className="mt-2 flex w-full items-center gap-2">
          <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="6-digit code" className={`${inputCls} max-w-[140px]`} />
          <button onClick={() => consent(l)} disabled={busy || otp.length !== 6} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40">
            Confirm
          </button>
        </div>
      )}
      {side === "guardian" && l.status === "active" && activity[l._id] && (
        <div className="mt-2 w-full text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {activity[l._id].month
            ? `This month — in ${fmt(activity[l._id].month.income, activity[l._id].month.currency)} · out ${fmt(activity[l._id].month.expense, activity[l._id].month.currency)} · net ${fmt(activity[l._id].month.net, activity[l._id].month.currency)}`
            : "No activity recorded yet"}
          {activity[l._id].trustScore ? ` · Trust ${activity[l._id].trustScore.grade}` : ""}
          {" · "}{activity[l._id].note}
        </div>
      )}
    </div>
  );

  return (
    <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm dark:border-sky-900 dark:bg-slate-900">
      <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400">Guardian</h3>
      <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        Junior accounts need a parent or guardian. They approve by phone, see monthly totals only, and can revoke anytime.
      </p>

      <div className="mt-3 space-y-2">
        {liveMinor && linkRow(liveMinor, "minor")}
        {pendingMinor && linkRow(pendingMinor, "minor")}
        {isMinor && !liveMinor && (
          <div className="flex flex-wrap items-center gap-2">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Guardian's phone (e.g. 0712…)" className={`${inputCls} max-w-[220px]`} />
            <button onClick={invite} disabled={busy || !phone.trim()} className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40">
              {pendingMinor ? "Resend invite" : "Invite guardian"}
            </button>
          </div>
        )}
        {asGuardian.map((l) => linkRow(l, "guardian"))}
        {!isMinor && asMinor.length === 0 && asGuardian.length === 0 && (
          <p className="text-[11px] text-slate-400">No guardian links.</p>
        )}
      </div>
      {note && <div className="mt-2 text-[11px] font-bold text-sky-700 dark:text-sky-300">{note}</div>}
    </div>
  );
}

// ===================== OVERVIEW =====================
function OverviewTab({ summary, insights, currency, onGo }) {
  const upcoming = summary?.obligations?.upcoming || [];
  const goals = summary?.goals || [];
  const toneStyle = {
    good: "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30",
    warn: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30",
    bad: "border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30",
    info: "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50",
  };
  const dotStyle = { good: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-rose-500", info: "bg-slate-400" };
  return (
    <div className="space-y-4">
      {insights?.insights?.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">Insights</h3>
          <ul className="mt-3 space-y-2.5">
            {insights.insights.map((ins) => (
              <li key={ins.id} className={`flex items-start gap-3 rounded-xl border p-3 ${toneStyle[ins.tone] || toneStyle.info}`}>
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotStyle[ins.tone] || dotStyle.info}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{ins.title}</div>
                  {ins.detail && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{ins.detail}</div>}
                </div>
                {ins.metric && (
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-black text-slate-800 dark:text-slate-100">{ins.metric.value}</div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{ins.metric.label}</div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {insights.disclaimer && <p className="mt-3 text-[10px] text-slate-400">{insights.disclaimer}</p>}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white"><CalendarClock size={16} className="text-amber-500" /> Upcoming bills</h3>
          <button onClick={() => onGo("bills")} className="text-xs font-bold text-violet-600">Manage</button>
        </div>
        {upcoming.length === 0 ? (
          <p className="mt-4 text-xs text-slate-400">No unpaid bills. Add rent, school fees, loan repayments and more.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {upcoming.slice(0, 6).map((o) => (
              <li key={o._id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-800 dark:text-slate-100">{o.title}</div>
                  <div className="text-[11px] text-slate-400">Due {new Date(o.dueDate).toLocaleDateString()}</div>
                </div>
                <span className="text-sm font-black text-slate-700 dark:text-slate-200">{fmt(o.amount, o.currency || currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white"><Target size={16} className="text-emerald-500" /> Savings goals</h3>
          <button onClick={() => onGo("goals")} className="text-xs font-bold text-violet-600">Manage</button>
        </div>
        {goals.length === 0 ? (
          <p className="mt-4 text-xs text-slate-400">No active goals. Create one for emergencies, school fees, land — anything.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {goals.slice(0, 5).map((g) => (
              <li key={g.id}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">{g.name}</span>
                  <span className="font-black text-slate-500">{g.progress}%</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${g.progress}%` }} />
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">{fmt(g.savedAmount, currency)} of {fmt(g.targetAmount, currency)}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
      </div>
    </div>
  );
}

// ===================== ENTRIES =====================
function EntriesTab({ entries, goals, currency, showForm, setShowForm, onChanged }) {
  const [form, setForm] = useState({ entryType: "expense", category: "food", amount: "", source: "cash", occurredAt: new Date().toISOString().slice(0, 10), note: "", goalId: "" });
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");

  const set = (k) => (e) => {
    const v = e.target.value;
    setForm((f) => {
      const next = { ...f, [k]: v };
      if (k === "entryType") next.category = ENTRY_CATEGORIES[v][0];
      if (k === "goalId" && !v) next.goalId = "";
      return next;
    });
  };

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/personal/entries", {
        entryType: form.entryType,
        category: form.category,
        amount: Number(form.amount),
        source: form.source,
        occurredAt: form.occurredAt,
        note: form.note || undefined,
        goalId: form.goalId || undefined,
      });
      setForm({ ...form, amount: "", note: "" });
      setShowForm(false);
      onChanged();
    } catch { alert("Could not save entry"); }
    finally { setBusy(false); }
  }

  async function remove(id) {
    if (!window.confirm("Delete this record?")) return;
    try { await api.delete(`/personal/entries/${id}`); onChanged(); }
    catch { alert("Could not delete"); }
  }

  const shown = filter ? entries.filter((e) => e.entryType === filter) : entries;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {["", "income", "expense"].map((f) => (
            <button key={f || "all"} onClick={() => setFilter(f)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-black capitalize transition ${filter === f ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
              {f || "All"}
            </button>
          ))}
        </div>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-black text-white hover:bg-violet-700">
          <Plus size={14} /> Add record
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3">
          <div>
            <label className={labelCls}>Type</label>
            <select value={form.entryType} onChange={set("entryType")} className={inputCls}>
              <option value="income">Money in</option><option value="expense">Money out</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Category</label>
            <select value={form.category} onChange={set("category")} className={inputCls}>
              {ENTRY_CATEGORIES[form.entryType].map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Amount ({currency})</label>
            <input type="number" min="1" step="0.01" required value={form.amount} onChange={set("amount")} className={inputCls} placeholder="0" />
          </div>
          <div>
            <label className={labelCls}>Where is the money?</label>
            <select value={form.source} onChange={set("source")} className={inputCls}>
              {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Date</label>
            <input type="date" required value={form.occurredAt} onChange={set("occurredAt")} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Note (optional)</label>
            <input value={form.note} onChange={set("note")} className={inputCls} placeholder="e.g. matatu to town" />
          </div>
          {form.entryType === "income" && goals.length > 0 && (
            <div className="sm:col-span-3">
              <label className={labelCls}>Contribute to goal (optional)</label>
              <select value={form.goalId} onChange={set("goalId")} className={inputCls}>
                <option value="">— none —</option>
                {goals.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.progress}%)</option>)}
              </select>
            </div>
          )}
          <div className="sm:col-span-3">
            <button type="submit" disabled={busy} className="rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-black text-white hover:bg-violet-700 disabled:opacity-50">
              {busy ? "Saving…" : "Save record"}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {shown.length === 0 ? (
          <p className="p-8 text-center text-xs font-semibold text-slate-400">No records yet — add your first income or expense.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.slice(0, 100).map((e) => (
              <li key={e._id} className="flex items-center gap-3 px-4 py-3">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${e.entryType === "income" ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300"}`}>
                  {e.entryType === "income" ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold capitalize text-slate-800 dark:text-slate-100">{e.category.replace(/_/g, " ")}</div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(e.occurredAt).toLocaleDateString()} · {e.source}{e.note ? ` · ${e.note}` : ""}
                  </div>
                </div>
                <span className={`text-sm font-black ${e.entryType === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {e.entryType === "income" ? "+" : "−"}{fmt(e.amount, e.currency)}
                </span>
                <button onClick={() => remove(e._id)} className="rounded-lg p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40" title="Delete">
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ===================== GOALS =====================
function GoalsTab({ goals, currency, showForm, setShowForm, onChanged }) {
  const [form, setForm] = useState({ name: "", type: "general", targetAmount: "", targetDate: "", source: "mixed", note: "" });
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/personal/goals", { ...form, targetAmount: Number(form.targetAmount), targetDate: form.targetDate || undefined });
      setForm({ name: "", type: "general", targetAmount: "", targetDate: "", source: "mixed", note: "" });
      setShowForm(false);
      onChanged();
    } catch { alert("Could not create goal"); }
    finally { setBusy(false); }
  }

  async function adjust(goalId) {
    const raw = window.prompt("Amount to add (positive) or remove (negative):");
    if (!raw) return;
    try { await api.post(`/personal/goals/${goalId}/adjust`, { delta: Number(raw) }); onChanged(); }
    catch (err) { alert(err?.response?.data?.message || "Adjustment failed"); }
  }

  async function remove(id) {
    if (!window.confirm("Delete this goal? Linked records are kept.")) return;
    try { await api.delete(`/personal/goals/${id}`); onChanged(); }
    catch { alert("Could not delete"); }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-black text-white hover:bg-violet-700">
          <Plus size={14} /> New goal
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className={labelCls}>Goal name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. School fees 2027" />
          </div>
          <div>
            <label className={labelCls}>Type</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={inputCls}>
              {GOAL_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Target amount ({currency})</label>
            <input type="number" min="1" required value={form.targetAmount} onChange={(e) => setForm({ ...form, targetAmount: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Target date (optional)</label>
            <input type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Money sits in</label>
            <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className={inputCls}>
              {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}<option value="mixed">mixed</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <button type="submit" disabled={busy} className="rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-black text-white hover:bg-violet-700 disabled:opacity-50">
              {busy ? "Creating…" : "Create goal"}
            </button>
          </div>
        </form>
      )}

      {goals.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <PiggyBank size={32} className="mx-auto text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-500">No goals yet</p>
          <p className="mt-1 text-xs text-slate-400">Emergency fund, school fees, land — set a target and track progress.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {goals.map((g) => (
            <div key={g.id || g._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-black text-slate-900 dark:text-white">{g.name}</div>
                  <div className="mt-0.5 text-[11px] capitalize text-slate-400">{(g.type || "").replace(/_/g, " ")}{g.targetDate ? ` · due ${new Date(g.targetDate).toLocaleDateString()}` : ""}</div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-black capitalize ${g.status === "completed" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{g.status}</span>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-500 transition-all" style={{ width: `${Math.min(100, (Number(g.savedAmount) / Number(g.targetAmount)) * 100)}%` }} />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">{fmt(g.savedAmount, currency)} / {fmt(g.targetAmount, currency)}</span>
                <span className="font-black text-violet-600">{Math.round((Number(g.savedAmount) / Number(g.targetAmount)) * 100)}%</span>
              </div>
              <div className="mt-3 flex gap-2">
                <button onClick={() => adjust(g.id || g._id)} className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:text-slate-300">Adjust progress</button>
                <button onClick={() => remove(g.id || g._id)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-400 hover:border-rose-300 hover:text-rose-500 dark:border-slate-700"><Trash2 size={12} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ===================== BILLS =====================
function BillsTab({ obligations, currency, showForm, setShowForm, onChanged }) {
  const [form, setForm] = useState({ title: "", category: "rent", amount: "", dueDate: "", recurring: "none", note: "" });
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/personal/obligations", { ...form, amount: Number(form.amount) });
      setForm({ title: "", category: "rent", amount: "", dueDate: "", recurring: "none", note: "" });
      setShowForm(false);
      onChanged();
    } catch { alert("Could not add bill"); }
    finally { setBusy(false); }
  }

  async function pay(id) {
    try { await api.post(`/personal/obligations/${id}/paid`); onChanged(); }
    catch { alert("Could not mark paid"); }
  }

  async function remove(id) {
    if (!window.confirm("Delete this obligation?")) return;
    try { await api.delete(`/personal/obligations/${id}`); onChanged(); }
    catch { alert("Could not delete"); }
  }

  const statusStyle = {
    overdue: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
    due_soon: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    upcoming: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-black text-white hover:bg-violet-700">
          <Plus size={14} /> Add bill
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className={labelCls}>What is it?</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. Rent — June" />
          </div>
          <div>
            <label className={labelCls}>Category</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
              {OBLIGATION_CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Amount ({currency})</label>
            <input type="number" min="1" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Due date</label>
            <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Repeats</label>
            <select value={form.recurring} onChange={(e) => setForm({ ...form, recurring: e.target.value })} className={inputCls}>
              <option value="none">One-off</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <button type="submit" disabled={busy} className="rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-black text-white hover:bg-violet-700 disabled:opacity-50">
              {busy ? "Adding…" : "Add bill"}
            </button>
          </div>
        </form>
      )}

      {obligations.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <CalendarClock size={32} className="mx-auto text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-500">No upcoming bills</p>
          <p className="mt-1 text-xs text-slate-400">Track rent, school fees, loan repayments — never miss a deadline.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {obligations.map((o) => {
              const due = new Date(o.dueDate);
              const days = Math.ceil((due.getTime() - Date.now()) / 864e5);
              const status = o.status === "overdue" || days < 0 ? "overdue" : days <= 7 ? "due_soon" : "upcoming";
              return (
                <li key={o._id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-slate-800 dark:text-slate-100">{o.title}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${statusStyle[status]}`}>{status.replace("_", " ")}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Due {due.toLocaleDateString()}{o.recurring !== "none" ? ` · repeats ${o.recurring}` : ""}
                    </div>
                  </div>
                  <span className="text-sm font-black text-slate-700 dark:text-slate-200">{fmt(o.amount, o.currency || currency)}</span>
                  <button onClick={() => pay(o._id)} title="Mark paid" className="rounded-lg border border-emerald-200 p-1.5 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-900 dark:hover:bg-emerald-950/40"><CheckCircle2 size={14} /></button>
                  <button onClick={() => remove(o._id)} className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40"><Trash2 size={14} /></button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

// ===================== BUDGETS =====================
function BudgetsTab({ budgets, currency, onChanged }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ category: "food", period: "monthly", amount: "", isOverall: false });
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/personal/budgets", { ...form, amount: Number(form.amount) });
      setShowForm(false);
      onChanged();
    } catch (err) { alert(err?.response?.data?.message || "Could not create budget"); }
    finally { setBusy(false); }
  }

  async function remove(id) {
    try { await api.delete(`/personal/budgets/${id}`); onChanged(); }
    catch { alert("Could not delete"); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-400">Spending ceilings measured against your recorded expenses. Budgets never move money.</p>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-black text-white hover:bg-violet-700">
          <Plus size={14} /> New budget
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-4">
          <div>
            <label className={labelCls}>Category</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} disabled={form.isOverall} className={inputCls}>
              {ENTRY_CATEGORIES.expense.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Period</label>
            <select value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} className={inputCls}>
              <option value="weekly">Weekly</option><option value="monthly">Monthly</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Limit ({currency})</label>
            <input type="number" min="1" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} />
          </div>
          <div className="flex items-end gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={form.isOverall} onChange={(e) => setForm({ ...form, isOverall: e.target.checked })} /> Overall
            </label>
            <button type="submit" disabled={busy} className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-black text-white hover:bg-violet-700 disabled:opacity-50">{busy ? "…" : "Add"}</button>
          </div>
        </form>
      )}

      {budgets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-bold text-slate-500">No budgets yet</p>
          <p className="mt-1 text-xs text-slate-400">Set a monthly food budget of KES 8,000 and watch it fill as you record expenses.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {budgets.map((b) => (
            <div key={b._id} className={`rounded-2xl border bg-white p-5 shadow-sm dark:bg-slate-900 ${b.overBudget ? "border-rose-300 dark:border-rose-900" : "border-slate-200 dark:border-slate-800"}`}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-black capitalize text-slate-900 dark:text-white">{b.isOverall ? "Overall spending" : b.category.replace(/_/g, " ")}</div>
                  <div className="text-[11px] text-slate-400">{b.period} budget</div>
                </div>
                <button onClick={() => remove(b._id)} className="text-slate-300 hover:text-rose-500"><Trash2 size={14} /></button>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className={`h-full rounded-full transition-all ${b.overBudget ? "bg-rose-500" : b.percentUsed > 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, b.percentUsed)}%` }} />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">{fmt(b.spent, currency)} of {fmt(b.amount, currency)}</span>
                <span className={`font-black ${b.overBudget ? "text-rose-600 dark:text-rose-400" : "text-slate-500"}`}>{b.percentUsed}%</span>
              </div>
              {b.overBudget && <p className="mt-1 text-[11px] font-bold text-rose-500">Over budget by {fmt(b.spent - b.amount, currency)}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ===================== DEBTS =====================
function DebtsTab({ debts, debtsWithMe, currency, onChanged }) {
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState({ direction: "borrowed", counterparty: "", principal: "", reason: "", dueDate: "", note: "" });
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/personal/debts", { ...form, principal: Number(form.principal), dueDate: form.dueDate || undefined });
      setForm({ direction: "borrowed", counterparty: "", principal: "", reason: "", dueDate: "", note: "" });
      setShowForm(false);
      onChanged();
    } catch (err) { alert(err?.response?.data?.message || "Could not create debt"); }
    finally { setBusy(false); }
  }

  async function ack(id) {
    try { await api.post(`/personal/debts/${id}/acknowledge`); onChanged(); }
    catch { alert("Could not acknowledge"); }
  }

  async function remove(id) {
    if (!window.confirm("Delete this debt record? Linked repayment entries are kept.")) return;
    try { await api.delete(`/personal/debts/${id}`); onChanged(); }
    catch { alert("Could not delete"); }
  }

  const shown = filter ? debts.filter((d) => d.direction === filter) : debts;
  const totalBorrowed = debts.filter((d) => d.direction === "borrowed" && d.status === "active").reduce((s, d) => s + Number(d.outstanding), 0);
  const totalLent = debts.filter((d) => d.direction === "lent" && d.status === "active").reduce((s, d) => s + Number(d.outstanding), 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/30">
          <div className="text-[11px] font-black uppercase tracking-wider text-rose-500">I owe</div>
          <div className="mt-1 text-xl font-black text-rose-700 dark:text-rose-300">{fmt(totalBorrowed, currency)}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
          <div className="text-[11px] font-black uppercase tracking-wider text-emerald-600">Owed to me</div>
          <div className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">{fmt(totalLent, currency)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {["", "borrowed", "lent"].map((f) => (
            <button key={f || "all"} onClick={() => setFilter(f)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-black capitalize transition ${filter === f ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
              {f === "borrowed" ? "I borrowed" : f === "lent" ? "I lent" : "All"}
            </button>
          ))}
        </div>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-black text-white hover:bg-violet-700">
          <Plus size={14} /> Record debt
        </button>
      </div>

      {showForm && (
        <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3">
          <div>
            <label className={labelCls}>Direction</label>
            <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })} className={inputCls}>
              <option value="borrowed">I borrowed (I owe)</option><option value="lent">I lent (they owe me)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Person</label>
            <input required value={form.counterparty} onChange={(e) => setForm({ ...form, counterparty: e.target.value })} className={inputCls} placeholder="Name or phone" />
          </div>
          <div>
            <label className={labelCls}>Amount ({currency})</label>
            <input type="number" min="1" required value={form.principal} onChange={(e) => setForm({ ...form, principal: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Due date (optional)</label>
            <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Reason (optional)</label>
            <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className={inputCls} placeholder="e.g. school fees" />
          </div>
          <div>
            <label className={labelCls}>Note (optional)</label>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} />
          </div>
          <div className="sm:col-span-3">
            <button type="submit" disabled={busy} className="rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-black text-white hover:bg-violet-700 disabled:opacity-50">{busy ? "Saving…" : "Save debt"}</button>
          </div>
        </form>
      )}

      {debtsWithMe.length > 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-900 dark:bg-indigo-950/30">
          <h3 className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-300">Debts involving you</h3>
          <ul className="mt-2 space-y-1.5">
            {debtsWithMe.map((d) => (
              <li key={d._id} className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">{d.counterparty} — you {d.directionFromMyView === "borrowed" ? "owe" : "are owed"} {fmt(d.outstanding, d.currency || currency)}</span>
                <span className={`text-[10px] font-black ${d.acknowledged ? "text-emerald-600" : "text-amber-600"}`}>{d.acknowledged ? "acknowledged" : "pending ack"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-bold text-slate-500">No debts recorded</p>
          <p className="mt-1 text-xs text-slate-400">Track money you borrowed or lent — repayments link to your money records automatically.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((d) => (
              <li key={d._id} className="flex items-center gap-3 px-4 py-3">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${d.direction === "borrowed" ? "bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300" : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300"}`}>
                  {d.direction === "borrowed" ? "↓" : "↑"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-800 dark:text-slate-100">{d.counterparty}</span>
                    {d.overdue && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[9px] font-black text-rose-600 dark:bg-rose-950 dark:text-rose-300">OVERDUE</span>}
                    {d.status === "settled" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-black text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300">SETTLED</span>}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {d.direction === "borrowed" ? "I owe" : "Owed to me"}{d.reason ? ` · ${d.reason}` : ""}{d.dueDate ? ` · due ${new Date(d.dueDate).toLocaleDateString()}` : ""}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-black text-slate-700 dark:text-slate-200">{fmt(d.outstanding, d.currency || currency)}</div>
                  <div className="text-[10px] text-slate-400">of {fmt(d.principal, d.currency || currency)}</div>
                </div>
                {!d.acknowledgedAt && d.counterpartyUserId && (
                  <button onClick={() => ack(d._id)} className="rounded-lg border border-indigo-200 px-2 py-1 text-[10px] font-bold text-indigo-600 hover:bg-indigo-50 dark:border-indigo-900 dark:hover:bg-indigo-950/40">Ack</button>
                )}
                <button onClick={() => remove(d._id)} className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40"><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ===================== CALENDAR =====================
function CalendarTab({ calendar, month, setMonth, currency }) {
  const events = calendar?.events || [];

  const shiftMonth = (delta) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };

  // Group events by day-of-month for the grid.
  const byDay = {};
  for (const ev of events) {
    const day = new Date(ev.date).getDate();
    (byDay[day] = byDay[day] || []).push(ev);
  }

  const [year, mon] = month.split("-").map(Number);
  const firstWeekday = (new Date(year, mon - 1, 1).getDay() + 6) % 7; // Monday=0
  const daysInMonth = new Date(year, mon, 0).getDate();
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === mon - 1;

  const kindStyle = {
    obligation: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    goal_deadline: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    income: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    expense: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
  };
  const kindLabel = { obligation: "Bill", goal_deadline: "Goal", income: "Income", expense: "Expense" };

  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black text-slate-900 dark:text-white">
          {new Date(year, mon - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </h3>
        <div className="flex gap-1.5">
          <button onClick={() => shiftMonth(-1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-500 hover:border-violet-300 dark:border-slate-700">← Prev</button>
          <button onClick={() => setMonth(new Date().toISOString().slice(0, 7))} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-500 hover:border-violet-300 dark:border-slate-700">Today</button>
          <button onClick={() => shiftMonth(1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-500 hover:border-violet-300 dark:border-slate-700">Next →</button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-7 border-b border-slate-100 text-center text-[10px] font-black uppercase tracking-wider text-slate-400 dark:border-slate-800">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, i) => {
            if (day === null) return <div key={`e${i}`} className="min-h-[64px] border-b border-r border-slate-50 dark:border-slate-800/50" />;
            const dayEvents = byDay[day] || [];
            const isToday = isCurrentMonth && today.getDate() === day;
            return (
              <div key={day} className={`min-h-[64px] border-b border-r border-slate-50 p-1.5 dark:border-slate-800/50 ${isToday ? "bg-violet-50/60 dark:bg-violet-950/20" : ""}`}>
                <div className={`text-[11px] font-black ${isToday ? "text-violet-600" : "text-slate-400"}`}>{day}</div>
                <div className="mt-0.5 space-y-0.5">
                  {dayEvents.slice(0, 2).map((ev) => (
                    <div key={ev.id} className={`truncate rounded px-1 py-0.5 text-[9px] font-bold ${kindStyle[ev.kind] || kindStyle.expense}`} title={`${ev.title} — ${fmt(ev.amount, ev.currency || currency)}`}>
                      {kindLabel[ev.kind] || ev.kind}: {ev.title}
                    </div>
                  ))}
                  {dayEvents.length > 2 && <div className="px-1 text-[9px] font-bold text-slate-400">+{dayEvents.length - 2} more</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {events.length === 0 ? (
        <p className="text-center text-xs text-slate-400">Nothing scheduled this month — bills, goal deadlines and large entries appear here.</p>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400">This month</h3>
          <ul className="mt-2 space-y-1.5">
            {events.map((ev) => (
              <li key={ev.id} className="flex items-center gap-3 text-xs">
                <span className="w-20 shrink-0 font-bold text-slate-400">{new Date(ev.date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${kindStyle[ev.kind] || kindStyle.expense}`}>{kindLabel[ev.kind] || ev.kind}</span>
                <span className="min-w-0 flex-1 truncate font-bold text-slate-700 dark:text-slate-200">{ev.title}</span>
                <span className="shrink-0 font-black text-slate-600 dark:text-slate-300">{fmt(ev.amount, ev.currency || currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ===================== ONBOARDING =====================
const ONBOARDING_STEPS = [
  {
    key: 'primaryGoal',
    question: 'What would you primarily like to achieve?',
    options: ['emergency_fund', 'school_fees', 'rent_bills', 'business_capital', 'land', 'general_savings'],
  },
  {
    key: 'incomeType',
    question: 'How do you receive your income?',
    options: ['salary', 'business', 'irregular', 'casual', 'multiple', 'none'],
  },
  {
    key: 'biggestChallenge',
    question: 'What is your biggest financial challenge?',
    options: ['daily_expenses', 'saving_consistently', 'managing_debts', 'planning_bills', 'tracking_money'],
  },
  {
    key: 'savePreference',
    question: 'How would you prefer to save?',
    options: ['daily', 'weekly', 'monthly', 'whenever'],
  },
];

function OnboardingCard({ space, onDone }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const current = ONBOARDING_STEPS[step];

  const finish = async (skip = false) => {
    setBusy(true);
    try {
      await api.patch('/personal/space', {
        onboarding: skip ? {} : answers,
      });
      onDone();
    } catch { /* non-fatal — card just stays */ }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-3xl border border-violet-200 bg-gradient-to-br from-violet-50 to-indigo-50 p-6 shadow-sm dark:border-violet-900 dark:from-violet-950/40 dark:to-indigo-950/40">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black text-slate-900 dark:text-white">Set up your Personal Space</h3>
        <span className="text-[11px] font-bold text-slate-400">{step + 1} of {ONBOARDING_STEPS.length} · skippable</span>
      </div>
      <p className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200">{current.question}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {current.options.map((opt) => (
          <button
            key={opt}
            onClick={() => {
              const next = { ...answers, [current.key]: opt };
              setAnswers(next);
              if (step < ONBOARDING_STEPS.length - 1) setStep(step + 1);
              else finishWith(next);
            }}
            className={`rounded-full border px-4 py-2 text-xs font-bold transition ${answers[current.key] === opt ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}
          >
            {opt.replace(/_/g, ' ')}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <button onClick={() => finish(true)} disabled={busy} className="text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
          Skip setup
        </button>
        {step > 0 && (
          <button onClick={() => setStep(step - 1)} className="text-xs font-bold text-violet-600">Back</button>
        )}
      </div>
    </div>
  );

  async function finishWith(ans) {
    setBusy(true);
    try {
      await api.patch('/personal/space', { onboarding: ans });
      onDone();
    } catch { /* stay */ }
    finally { setBusy(false); }
  }
}
