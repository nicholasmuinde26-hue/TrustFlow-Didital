import { useEffect, useState, useCallback } from 'react';
import { Siren, ScrollText, Fingerprint, RefreshCw, ShieldCheck } from 'lucide-react';
import securityService from '../services/security.service';
import Spinner from '@/shared/components/ui/Spinner';

const severityStyle = { CRITICAL: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300', HIGH: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300', MEDIUM: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300', LOW: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' };
const statusStyle = { OPEN: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300', INVESTIGATING: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300', CONTAINED: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300', RESOLVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' };
const trustStyle = { NORMAL: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300', MONITOR: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300', ELEVATED: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300', RESTRICTED: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' };
const dateTime = (value) => value ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
const TABS = [
  { id: 'incidents', label: 'Incidents', icon: Siren },
  { id: 'events', label: 'Event Explorer', icon: ScrollText },
  { id: 'trust', label: 'Trust Profiles', icon: Fingerprint },
];

export default function SecurityOperationsPage() {
  const [tab, setTab] = useState('incidents');
  const [incidents, setIncidents] = useState([]);
  const [events, setEvents] = useState({ events: [], total: 0 });
  const [profiles, setProfiles] = useState([]);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [eventFilters, setEventFilters] = useState({ eventType: '', decision: '', minRisk: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      if (tab === 'incidents') {
        const data = await securityService.getIncidents();
        setIncidents(data);
        setSelectedIncident((cur) => data.find((i) => i._id === cur?._id) || data[0] || null);
      } else if (tab === 'events') {
        setEvents(await securityService.getEvents({ ...eventFilters, limit: 100 }));
      } else {
        setProfiles(await securityService.getTrustProfiles());
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load security data.');
    } finally { setLoading(false); }
  }, [tab, eventFilters]);

  useEffect(() => { load(); }, [load]);

  const advanceIncident = async (id, status) => {
    const note = window.prompt(`Note for status "${status}" (optional):`) || '';
    await securityService.updateIncident(id, status, note);
    await load();
  };
  const resetProfile = async (entityType, entityId) => {
    if (!window.confirm(`Reset the trust profile for ${entityType} ${entityId}? Risk score returns to 0.`)) return;
    await securityService.resetTrustProfile(entityType, entityId);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Security Operations</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">Incident lifecycle, forensic event explorer and actor trust profiles.</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="flex gap-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)} className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${tab === id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {loading ? <Spinner /> : error ? (
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-sm font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}<button onClick={load} className="ml-3 underline">Retry</button></div>
      ) : tab === 'incidents' ? (
        <div className="grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
          <div className="rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 p-5 dark:border-slate-800"><h2 className="font-black text-slate-950 dark:text-white">Tracked incidents</h2><p className="mt-1 text-xs text-slate-500">Escalated from security alerts. Move each through OPEN → INVESTIGATING → CONTAINED → RESOLVED.</p></div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {incidents.length ? incidents.map((inc) => (
                <button key={inc._id} onClick={() => setSelectedIncident(inc)} className={`w-full p-5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${selectedIncident?._id === inc._id ? 'bg-indigo-50/70 dark:bg-indigo-950/30' : ''}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${severityStyle[inc.severity]}`}>{inc.severity}</span><span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${statusStyle[inc.status]}`}>{inc.status}</span></div>
                      <h3 className="mt-2 font-bold text-slate-900 dark:text-white">{inc.title}</h3>
                      <p className="mt-1 text-xs text-slate-500">{inc.number} · opened {dateTime(inc.createdAt)}</p>
                    </div>
                  </div>
                </button>
              )) : <div className="p-10 text-center text-sm text-slate-500"><ShieldCheck className="mx-auto mb-3 text-emerald-500" />No incidents. Escalate a critical alert from the Command Center to start one.</div>}
            </div>
          </div>
          <aside className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {selectedIncident ? (
              <>
                <div className="flex items-center justify-between"><h2 className="text-lg font-black text-slate-950 dark:text-white">{selectedIncident.number}</h2><span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${statusStyle[selectedIncident.status]}`}>{selectedIncident.status}</span></div>
                <p className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-100">{selectedIncident.title}</p>
                <div className="mt-5 space-y-2">
                  {(selectedIncident.timeline || []).slice().reverse().map((t, i) => (
                    <div key={i} className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800">
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{t.event}</div>
                      <div className="mt-1 text-xs text-slate-500">{t.detail} · {dateTime(t.at)}</div>
                    </div>
                  ))}
                </div>
                {selectedIncident.status !== 'RESOLVED' && (
                  <div className="mt-5 grid grid-cols-3 gap-2">
                    {['INVESTIGATING', 'CONTAINED', 'RESOLVED'].filter((s) => s !== selectedIncident.status).map((s) => (
                      <button key={s} onClick={() => advanceIncident(selectedIncident._id, s)} className="rounded-xl bg-slate-900 px-2 py-2.5 text-[11px] font-bold text-white hover:bg-slate-700">{s}</button>
                    ))}
                  </div>
                )}
              </>
            ) : <div className="py-12 text-center text-sm text-slate-500">Select an incident to review its timeline.</div>}
          </aside>
        </div>
      ) : tab === 'events' ? (
        <div className="rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-5 dark:border-slate-800">
            <div><label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Event type</label><input value={eventFilters.eventType} onChange={(e) => setEventFilters({ ...eventFilters, eventType: e.target.value })} placeholder="e.g. LOGIN_FAILED" className="mt-1 w-48 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" /></div>
            <div><label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Decision</label><select value={eventFilters.decision} onChange={(e) => setEventFilters({ ...eventFilters, decision: e.target.value })} className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"><option value="">All</option><option value="ALLOW">Allow</option><option value="MONITOR">Monitor</option><option value="BLOCK">Block</option><option value="HOLD">Hold</option></select></div>
            <div><label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Min risk</label><input type="number" min="0" max="100" value={eventFilters.minRisk} onChange={(e) => setEventFilters({ ...eventFilters, minRisk: e.target.value })} placeholder="0" className="mt-1 w-24 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white" /></div>
            <span className="ml-auto text-xs text-slate-400">{events.total} events</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {events.events?.length ? events.events.map((ev) => (
              <div key={ev._id} className="p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="font-mono text-xs font-black text-indigo-600 dark:text-indigo-400">{ev.eventType}</div>
                  <div className="text-xs text-slate-400">{dateTime(ev.createdAt)}</div>
                </div>
                <div className="mt-1 text-sm text-slate-700 dark:text-slate-200">Decision: <span className="font-bold">{ev.decision}</span> · Risk {ev.riskScore}/100{ev.network?.ip ? ` · ${ev.network.ip}` : ''}{ev.actor?.userId ? ` · user ${ev.actor.userId}` : ''}</div>
                {ev.signals?.length > 0 && <div className="mt-1 text-xs text-slate-500">Signals: {ev.signals.map((s) => s.code || s).join(', ')}</div>}
              </div>
            )) : <div className="p-10 text-center text-sm text-slate-500">No security events match these filters.</div>}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 p-5 dark:border-slate-800"><h2 className="font-black text-slate-950 dark:text-white">Actor trust profiles</h2><p className="mt-1 text-xs text-slate-500">Accumulated risk per user/device. Reset a profile after a false positive or resolved incident.</p></div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {profiles.length ? profiles.map((p) => (
              <div key={p._id} className="flex flex-wrap items-center gap-4 p-5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="font-bold text-slate-900 dark:text-white">{p.entityType} · {p.entityId}</span><span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${trustStyle[p.trustState] || trustStyle.NORMAL}`}>{p.trustState}</span></div>
                  <div className="mt-1 text-xs text-slate-500">Risk {p.riskScore}/100 · {p.knownDevices?.length || 0} devices · {p.knownIps?.length || 0} IPs · last event {dateTime(p.lastEventAt)}</div>
                </div>
                {p.entityType === 'USER' && p.riskScore > 0 && (
                  <button onClick={() => resetProfile(p.entityType, p.entityId)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Reset risk</button>
                )}
              </div>
            )) : <div className="p-10 text-center text-sm text-slate-500">No trust profiles yet — they are created as security events are scored.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
