import { useEffect, useState } from "react";
import { Settings2, AlertTriangle, UserPlus, Download, Wrench } from "lucide-react";
import adminService from "../services/admin.service";

export default function AdminPlatformSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setSettings(await adminService.getPlatformSettings());
    } catch (e) {
      setError(e?.response?.data?.message || "Failed to load platform settings.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const toggle = (key) => setSettings((s) => ({ ...s, [key]: !s[key] }));

  async function save(e) {
    e.preventDefault();
    setError(null); setSaved(false);
    const password = window.prompt("Confirm your admin password to change platform settings (step-up, valid 5 minutes):");
    if (!password) return;
    setSaving(true);
    try {
      await adminService.requestStepUp(password);
      const updated = await adminService.updatePlatformSettings({
        maintenanceMode: settings.maintenanceMode,
        maintenanceMessage: settings.maintenanceMessage || "",
        registrationEnabled: settings.registrationEnabled,
      });
      setSettings(updated);
      setSaved(true);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function exportCsv(path, filename) {
    try {
      await adminService.downloadCsv(path, filename);
    } catch {
      setError("Export failed — you may not have permission for this dataset.");
    }
  }

  if (loading) return <div className="text-sm font-bold text-slate-400">Loading platform settings…</div>;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white"><Settings2 className="text-indigo-600" size={24} /> Platform Settings</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Platform-wide switches and data export. Changes require Super Admin step-up confirmation and are recorded in the admin activity log.
        </p>
      </div>

      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}
      {saved && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">Platform settings saved.</div>}

      <form onSubmit={save} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
          <div className="flex items-start gap-3">
            <Wrench className="mt-0.5 shrink-0 text-amber-600" size={18} />
            <div>
              <div className="text-sm font-black text-slate-900 dark:text-white">Maintenance mode</div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                When on, all member-facing API traffic returns a maintenance notice. Admin console, auth, and health checks stay reachable so you can turn it back off.
              </div>
            </div>
          </div>
          <button type="button" onClick={() => toggle("maintenanceMode")} className={`relative h-7 w-12 shrink-0 rounded-full transition ${settings.maintenanceMode ? "bg-amber-500" : "bg-slate-300 dark:bg-slate-600"}`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${settings.maintenanceMode ? "left-6" : "left-1"}`} />
          </button>
        </div>

        {settings.maintenanceMode && (
          <div>
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Maintenance message (shown to members)</label>
            <textarea value={settings.maintenanceMessage} onChange={(e) => setSettings({ ...settings, maintenanceMessage: e.target.value })} maxLength={500} rows={3} placeholder="e.g. Scheduled upgrade tonight 11pm–1am. We'll be back shortly." className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </div>
        )}

        <div className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
          <div className="flex items-start gap-3">
            <UserPlus className="mt-0.5 shrink-0 text-indigo-600" size={18} />
            <div>
              <div className="text-sm font-black text-slate-900 dark:text-white">New registrations</div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                When off, the register endpoint rejects new sign-ups with a "registrations closed" message. Existing members can still log in.
              </div>
            </div>
          </div>
          <button type="button" onClick={() => toggle("registrationEnabled")} className={`relative h-7 w-12 shrink-0 rounded-full transition ${settings.registrationEnabled ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${settings.registrationEnabled ? "left-6" : "left-1"}`} />
          </button>
        </div>

        <button type="submit" disabled={saving} className="w-full rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-black text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50">
          {saving ? "Saving…" : "Save platform settings"}
        </button>
      </form>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-slate-500"><Download size={16} /> Export data (CSV)</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Downloads up to 50,000 records. Exports are permission-gated and logged.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <button onClick={() => exportCsv("/admin/export/users.csv", "chamamanager-users.csv")} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Users
          </button>
          <button onClick={() => exportCsv("/admin/export/transactions.csv", "chamamanager-transactions.csv")} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Transactions
          </button>
          <button onClick={() => exportCsv("/admin/export/contributions.csv", "chamamanager-contributions.csv")} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Contributions
          </button>
        </div>
        {settings && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-[11px] font-bold text-slate-400 dark:bg-slate-800/60">
            <AlertTriangle size={12} /> Last changed {settings.updatedAt ? new Date(settings.updatedAt).toLocaleString() : "—"}
          </div>
        )}
      </div>
    </div>
  );
}
