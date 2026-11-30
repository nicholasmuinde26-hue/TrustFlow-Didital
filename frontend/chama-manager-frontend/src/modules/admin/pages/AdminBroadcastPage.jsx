import { useState } from "react";
import { Megaphone, Send, Users } from "lucide-react";
import adminService from "../services/admin.service";

const CATEGORIES = [
  { value: "system", label: "System / Announcement" },
  { value: "alert", label: "Alert" },
  { value: "membership", label: "Membership" },
  { value: "financial", label: "Financial" },
  { value: "governance", label: "Governance" },
];
const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const CHANNELS = [
  { value: "in-app", label: "In-app notification", hint: "Always available" },
  { value: "push", label: "Push notification", hint: "Expo push to devices" },
  { value: "sms", label: "SMS", hint: "Via Africa's Talking" },
  { value: "whatsapp", label: "WhatsApp", hint: "Via WhatsApp Business API" },
  { value: "email", label: "Email", hint: "Resend / SMTP" },
];

export default function AdminBroadcastPage() {
  const [form, setForm] = useState({ title: "", message: "", category: "system", priority: "normal", actionText: "", actionUrl: "" });
  const [channels, setChannels] = useState(["in-app"]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const toggleChannel = (value) =>
    setChannels((prev) => (prev.includes(value) ? prev.filter((c) => c !== value) : [...prev, value]));

  async function send(e) {
    e.preventDefault();
    setError(null); setResult(null);
    if (!form.title.trim() || !form.message.trim()) {
      setError("Title and message are required.");
      return;
    }
    if (!channels.length) {
      setError("Choose at least one delivery channel.");
      return;
    }
    const password = window.prompt("Confirm your admin password to send a platform-wide broadcast (step-up, valid 5 minutes):");
    if (!password) return;
    setSending(true);
    try {
      await adminService.requestStepUp(password);
      const res = await adminService.broadcast({
        title: form.title.trim(),
        message: form.message.trim(),
        category: form.category,
        priority: form.priority,
        actionText: form.actionText.trim() || undefined,
        actionUrl: form.actionUrl.trim() || undefined,
        channels,
      });
      setResult(res.data || res);
      setForm({ title: "", message: "", category: "system", priority: "normal", actionText: "", actionUrl: "" });
    } catch (err) {
      setError(err?.response?.data?.message || "Broadcast failed to send.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white"><Megaphone className="text-indigo-600" size={24} /> Broadcast</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Send an in-app notification to every active member across all Chamas and contribution groups. Super Admin only — requires step-up confirmation and is recorded in the admin activity log.
        </p>
      </div>

      {result && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Users size={18} /> Broadcast delivered to {result.recipients} member{result.recipients === 1 ? "" : "s"}.
          </div>
          {result.channels && Object.keys(result.channels).length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              {Object.entries(result.channels).map(([ch, stats]) => (
                <div key={ch} className="flex justify-between py-1">
                  <span className="font-bold capitalize text-slate-600 dark:text-slate-300">{ch === "in-app" ? "In-app" : ch}</span>
                  <span className="text-slate-500">{stats.sent} sent{stats.failed ? ` · ${stats.failed} failed` : ""}</span>
                </div>
              ))}
              {result.skipped?.length > 0 && (
                <div className="mt-2 border-t border-slate-100 pt-2 text-amber-600 dark:border-slate-800 dark:text-amber-400">
                  Skipped (not configured on server): {result.skipped.join(", ")}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}

      <form onSubmit={send} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Title</label>
          <input value={form.title} onChange={set("title")} maxLength={140} placeholder="e.g. Scheduled maintenance this Sunday" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
        </div>
        <div>
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Message</label>
          <textarea value={form.message} onChange={set("message")} maxLength={2000} rows={5} placeholder="What every member needs to know…" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Category</label>
            <select value={form.category} onChange={set("category")} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Priority</label>
            <select value={form.priority} onChange={set("priority")} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Deliver via</label>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {CHANNELS.map((ch) => {
              const active = channels.includes(ch.value);
              return (
                <button
                  type="button"
                  key={ch.value}
                  onClick={() => toggleChannel(ch.value)}
                  className={`rounded-xl border px-4 py-3 text-left transition ${active ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40" : "border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800"}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`flex h-4 w-4 items-center justify-center rounded border text-[10px] font-black ${active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 text-transparent dark:border-slate-600"}`}>✓</span>
                    <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{ch.label}</span>
                  </div>
                  <div className="mt-1 pl-6 text-[11px] text-slate-500">{ch.hint}</div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">External channels are skipped automatically if their provider isn't configured on the server.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Button text (optional)</label>
            <input value={form.actionText} onChange={set("actionText")} maxLength={60} placeholder="Open app" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </div>
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Link (optional)</label>
            <input value={form.actionUrl} onChange={set("actionUrl")} placeholder="/support or https://…" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </div>
        </div>
        <button type="submit" disabled={sending} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-black text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50">
          <Send size={16} /> {sending ? "Sending…" : "Send to all members"}
        </button>
      </form>
    </div>
  );
}
