import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { AlertTriangle, Download, FileSpreadsheet, Loader2, Users } from 'lucide-react';
import Card from '@/shared/components/ui/Card/Card';
import Button from '@/shared/components/ui/Button/Button';
import api from '@/app/services/api';
import { useWorkspace } from '@/app/hooks/useWorkspace';

// ---------------------------------------------------------------------------
// Web parity for the mobile burial reports (chama-mobile/src/features/burial/
// reports.ts). Same endpoints, same columns — CSV is generated in the browser
// so the treasurer can open it in Excel without a server round-trip.
// ---------------------------------------------------------------------------

const kes = (value) => `KES ${Number(value || 0).toLocaleString('en-KE')}`;
const humanize = (value) => String(value || '—').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

const memberName = (m) => {
  const u = m?.user_id;
  if (!u) return m?.name || m?.full_name || 'Member';
  return (
    [u.first_name, u.last_name].filter(Boolean).join(' ') ||
    u.name ||
    [u.firstName, u.lastName].filter(Boolean).join(' ') ||
    'Member'
  );
};
const memberPhone = (m) => m?.phone || m?.user_id?.phone || m?.user_id?.phone_number || '';

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLine = (cells) => cells.map(csvCell).join(',');
const tableToCsv = (table) =>
  [table.title, '', csvLine(table.headers), ...table.rows.map(csvLine)].join('\n');

const downloadCsv = (table, filename) => {
  const blob = new Blob([tableToCsv(table)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

// ---- report fetchers (mirrors mobile reports.ts) ---------------------------

const fetchMemberRegister = async (workspaceId, workspaceName) => {
  const res = await api.get(`/chamas/${workspaceId}/members`);
  const data = res.data?.data;
  const members = Array.isArray(data) ? data : data?.members || data?.data || [];
  return {
    title: `${workspaceName} — Member Register`,
    headers: ['#', 'Name', 'Phone', 'Role', 'Status', 'Joined'],
    rows: members.map((m, i) => [
      String(i + 1),
      memberName(m),
      memberPhone(m),
      humanize(m?.role),
      humanize(m?.status || 'active'),
      fmtDate(m?.joined_at || m?.created_at || m?.createdAt),
    ]),
  };
};

const fetchCashbook = async (workspaceId, workspaceName) => {
  const res = await api.get(`/workspaces/${workspaceId}/finance/contributions`);
  const data = res.data?.data || res.data || {};
  const payments = Array.isArray(data.payments) ? data.payments : data?.payments || [];
  return {
    title: `${workspaceName} — Contributions Cashbook`,
    headers: ['Date', 'Member', 'Plan', 'Amount', 'Method', 'Reference', 'Status'],
    rows: payments.map((p) => [
      fmtDateTime(p.paid_at || p.recorded_at),
      p.member?.name || 'Member',
      p.plan?.name || '—',
      kes(p.amount),
      humanize(p.method),
      p.reference || p.external_reference || '—',
      humanize(p.status),
    ]),
  };
};

const fetchArrearsAgeing = async (workspaceId, workspaceName) => {
  const res = await api.get(`/burial-chama/chama/${workspaceId}/arrears-ageing`);
  const data = res.data?.data || res.data || {};
  const rows = [];
  for (const bucket of ['0-30', '31-60', '61-90', '90+']) {
    const b = data.buckets?.[bucket];
    if (b) rows.push([`${bucket} days`, String(b.obligations), kes(b.amount)]);
  }
  rows.push([]);
  rows.push(['Member', 'Phone', 'Role', 'Outstanding', 'Items', 'Oldest (days)', 'Bucket']);
  for (const m of data.members || []) {
    rows.push([
      m.member_name,
      m.member_phone || '',
      humanize(m.role),
      kes(m.outstanding),
      String(m.obligations),
      String(m.oldest_days_overdue),
      `${m.bucket}d`,
    ]);
  }
  return { title: `${workspaceName} — Arrears Ageing`, headers: [], rows: rows.map((r) => r.map(String)) };
};

const fetchLevyCollection = async (workspaceId, workspaceName) => {
  const res = await api.get(`/burial-chama/chama/${workspaceId}/cases`);
  const data = res.data?.data;
  const cases = Array.isArray(data) ? data : data?.cases || data?.data || [];
  const levyCases = cases.filter((c) => {
    const money = c.case_money || {};
    return money.levy_plan_id || Number(money.levy_expected) > 0;
  });
  return {
    title: `${workspaceName} — Case Levy Collection`,
    headers: ['Case', 'Deceased', 'Status', 'Levy expected', 'Levy collected', 'Outstanding', 'Progress'],
    rows: levyCases.map((c) => {
      const money = c.case_money || {};
      const expected = Number(money.levy_expected || 0);
      const collected = Number(money.levy_collected || 0);
      const pct = expected > 0 ? Math.round((collected / expected) * 100) : 0;
      const deceased =
        c.deceased?.full_name ||
        [c.deceased?.first_name, c.deceased?.last_name].filter(Boolean).join(' ') ||
        '—';
      return [
        c.case_number || String(c._id).slice(-6),
        deceased,
        humanize(c.status),
        kes(expected),
        kes(collected),
        kes(Math.max(0, expected - collected)),
        `${pct}%`,
      ];
    }),
  };
};

const REPORTS = [
  {
    id: 'member-register',
    title: 'Member register',
    desc: 'Every active member: name, phone, role, status and join date.',
    filename: 'member-register.csv',
    icon: Users,
    fetch: fetchMemberRegister,
  },
  {
    id: 'cashbook',
    title: 'Contributions cashbook',
    desc: 'Every confirmed contribution payment with member, plan, method and reference.',
    filename: 'contributions-cashbook.csv',
    icon: FileSpreadsheet,
    fetch: fetchCashbook,
  },
  {
    id: 'arrears',
    title: 'Arrears ageing',
    desc: 'Outstanding welfare dues bucketed by age, with per-member detail.',
    filename: 'arrears-ageing.csv',
    icon: AlertTriangle,
    fetch: fetchArrearsAgeing,
  },
  {
    id: 'levy-collection',
    title: 'Case levy collection',
    desc: 'Per-case levy expected vs collected with collection progress.',
    filename: 'case-levy-collection.csv',
    icon: Download,
    fetch: fetchLevyCollection,
  },
];

export default function BurialReportsPage() {
  const { workspaceId } = useParams();
  const { currentWorkspace } = useWorkspace();
  const workspaceName = currentWorkspace?.name || currentWorkspace?.chama_name || 'Chama';
  const [busy, setBusy] = useState(null);

  const exportReport = async (report) => {
    if (busy) return;
    setBusy(report.id);
    try {
      const table = await report.fetch(String(workspaceId), workspaceName);
      downloadCsv(table, report.filename);
      toast.success(`${report.title} exported`);
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Could not build that report. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-950">Reports & exports</h1>
        <p className="text-sm text-slate-500">
          Download burial-chama registers as CSV (opens in Excel). AGM-ready annual member
          statements are under Members → member profile → Contributions → Year → PDF.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {REPORTS.map((report) => {
          const Icon = report.icon;
          return (
            <Card key={report.id} className="p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  <Icon size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-slate-900">{report.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">{report.desc}</p>
                </div>
              </div>
              <Button
                onClick={() => exportReport(report)}
                loading={busy === report.id}
                disabled={Boolean(busy)}
                className="mt-4 inline-flex items-center gap-2"
              >
                {busy === report.id ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                Download CSV
              </Button>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
