import api, { unwrap } from '../../api/client';
import { burialApi } from './api';

// ======================================================
// BURIAL REPORT SUITE
// ======================================================
// Each report is a flat table (headers + string rows) that
// renders to PDF through expo-print and to CSV for Excel.
// All data comes from existing read endpoints — nothing is
// recomputed or stored client-side.
// ======================================================

export type ReportTable = {
  title: string;
  headers: string[];
  rows: string[][];
};

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const fmtDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const kes = (value: any) => `KES ${Number(value || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;

const humanize = (value?: string | null) =>
  String(value || '—').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

const memberName = (m: any): string => {
  const u = m?.user_id;
  if (!u) return m?.name || m?.full_name || 'Member';
  return (
    [u.first_name, u.last_name].filter(Boolean).join(' ') ||
    u.name ||
    [u.firstName, u.lastName].filter(Boolean).join(' ') ||
    'Member'
  );
};

const memberPhone = (m: any): string => m?.phone || m?.user_id?.phone || m?.user_id?.phone_number || '';

export const fetchMemberRegister = async (workspaceId: string, workspaceName = 'Chama'): Promise<ReportTable> => {
  const res = unwrap<any>(await api.get(`/chamas/${workspaceId}/members`));
  const members = Array.isArray(res) ? res : res?.members || res?.data || [];
  return {
    title: `${workspaceName} — Member Register`,
    headers: ['#', 'Name', 'Phone', 'Role', 'Status', 'Joined'],
    rows: members.map((m: any, i: number) => [
      String(i + 1),
      memberName(m),
      memberPhone(m),
      humanize(m?.role),
      humanize(m?.status || 'active'),
      fmtDate(m?.joined_at || m?.created_at || m?.createdAt),
    ]),
  };
};

export const fetchCashbook = async (workspaceId: string, workspaceName = 'Chama'): Promise<ReportTable> => {
  const res = unwrap<any>(await api.get(`/v1/workspaces/${workspaceId}/finance/contributions`));
  const payments = Array.isArray(res?.payments) ? res.payments : res?.data?.payments || [];
  return {
    title: `${workspaceName} — Contributions Cashbook`,
    headers: ['Date', 'Member', 'Plan', 'Amount', 'Method', 'Reference', 'Status'],
    rows: payments.map((p: any) => [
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

export const fetchArrearsAgeing = async (workspaceId: string, workspaceName = 'Chama'): Promise<ReportTable> => {
  const data = await burialApi.arrearsAgeing(workspaceId);
  const rows: string[][] = [];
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
  return {
    title: `${workspaceName} — Arrears Ageing`,
    headers: [],
    rows: rows.map((r) => r.map(String)),
  };
};

export const fetchLevyCollection = async (workspaceId: string, workspaceName = 'Chama'): Promise<ReportTable> => {
  const res = unwrap<any>(await api.get(`/burial-chama/chama/${workspaceId}/cases`));
  const cases = Array.isArray(res) ? res : res?.data || res?.cases || [];
  const levyCases = cases.filter((c: any) => {
    const money = c.case_money || {};
    return money.levy_plan_id || Number(money.levy_expected) > 0;
  });
  return {
    title: `${workspaceName} — Case Levy Collection`,
    headers: ['Case', 'Deceased', 'Status', 'Levy expected', 'Levy collected', 'Outstanding', 'Progress'],
    rows: levyCases.map((c: any) => {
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

// ------------------------------------------------------
// Sharing helpers (lazy native requires — same pattern as
// PdfShareButton so Expo Go / missing modules degrade to CSV)
// ------------------------------------------------------

type PrintModule = typeof import('expo-print');
type SharingModule = typeof import('expo-sharing');

function getPrint(): PrintModule | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { requireOptionalNativeModule } = require('expo') as typeof import('expo');
  if (requireOptionalNativeModule('ExpoPrint') == null) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-print') ?? null;
  } catch {
    return null;
  }
}

function getSharing(): SharingModule | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { requireOptionalNativeModule } = require('expo') as typeof import('expo');
  if (requireOptionalNativeModule('ExpoSharing') == null) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-sharing') ?? null;
  } catch {
    return null;
  }
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const buildReportHtml = (report: ReportTable): string => {
  const headerCells = report.headers.length
    ? `<tr>${report.headers.map((h) => `<th style="text-align:left;padding:6px 8px;border-bottom:2px solid #2563eb;font-size:12px;">${escapeHtml(h)}</th>`).join('')}</tr>`
    : '';
  const bodyRows = report.rows
    .map((row) => {
      const cells = row.map((cell) => `<td style="padding:5px 8px;border-bottom:1px solid #eee;font-size:12px;">${escapeHtml(cell)}</td>`).join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; padding: 28px; color: #111; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .sub { color: #666; font-size: 11px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; }
    .foot { margin-top: 20px; color: #999; font-size: 10px; }
  </style></head><body>
    <h1>${escapeHtml(report.title)}</h1>
    <div class="sub">${escapeHtml(new Date().toLocaleString('en-KE'))}</div>
    <table>${headerCells}${bodyRows}</table>
    <div class="foot">Generated by ChamaManager</div>
  </body></html>`;
};

const csvEscape = (value: string) => `"${String(value).replace(/"/g, '""')}"`;

export const reportToCsv = (report: ReportTable): string => {
  const lines: string[] = [report.title, new Date().toISOString(), ''];
  if (report.headers.length) lines.push(report.headers.map(csvEscape).join(','));
  for (const row of report.rows) lines.push(row.map(csvEscape).join(','));
  return lines.join('\r\n');
};

export const shareReportPdf = async (report: ReportTable): Promise<boolean> => {
  const Print = getPrint();
  const Sharing = getSharing();
  if (!Print || !Sharing) return false;
  const { uri } = await Print.printToFileAsync({ html: buildReportHtml(report) });
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: report.title,
    UTI: 'com.adobe.pdf',
  });
  return true;
};

export const shareReportCsv = async (report: ReportTable, filename: string): Promise<boolean> => {
  const Sharing = getSharing();
  if (!Sharing) return false;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(Paths.cache, filename);
  file.write(reportToCsv(report));
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    dialogTitle: report.title,
    UTI: 'public.comma-separated-values-text',
  });
  return true;
};
