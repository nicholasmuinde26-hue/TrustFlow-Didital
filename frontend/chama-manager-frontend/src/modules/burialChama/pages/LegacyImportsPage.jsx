import { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  Archive, ArrowLeft, CheckCircle2, ChevronDown, Clock3, FileImage,
  RotateCcw, Search, Upload, Users, X,
} from 'lucide-react';
import Card from '@/shared/components/ui/Card/Card';
import Button from '@/shared/components/ui/Button/Button';
import Input from '@/shared/components/ui/Input/Input';
import Dialog from '@/shared/components/ui/Dialog';
import api from '@/app/services/api';
import { useWorkspace } from '@/app/hooks/useWorkspace';

const SOURCE_TYPES = ['paper_register', 'notebook', 'photos', 'mixed', 'manual'];
const OFFICIALS = ['chairperson', 'treasurer', 'secretary'];

const STATUS = {
  draft: { label: 'Draft', tone: 'slate' },
  in_review: { label: 'In review', tone: 'amber' },
  completed: { label: 'Completed', tone: 'emerald' },
  cancelled: { label: 'Cancelled', tone: 'rose' },
};

const RECORD_STATUS = {
  pending_review: { label: 'Pending review', tone: 'amber' },
  verified: { label: 'Verified', tone: 'emerald' },
  rejected: { label: 'Rejected', tone: 'rose' },
  imported: { label: 'Imported', tone: 'blue' },
  duplicate: { label: 'Duplicate', tone: 'rose' },
};

const badgeTone = {
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
};

const humanize = (value) =>
  String(value || '—').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

const memberLabel = (m) => {
  const u = m?.user_id;
  if (!u) return m?.name || m?.full_name || 'Member';
  return (
    [u.first_name, u.last_name].filter(Boolean).join(' ') ||
    u.name ||
    [u.firstName, u.lastName].filter(Boolean).join(' ') ||
    'Member'
  );
};

function Badge({ config }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${badgeTone[config.tone]}`}>
      {config.label}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className="mb-2 block text-sm font-medium text-slate-700">{label}</label>
      {children}
    </div>
  );
}

export default function LegacyImportsPage() {
  const { workspaceId, batchId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { role } = useWorkspace();
  const canManage = OFFICIALS.includes(role);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', source_type: 'mixed' });
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [importTarget, setImportTarget] = useState(null);
  const [importMembershipId, setImportMembershipId] = useState('');

  const listQuery = useQuery({
    queryKey: ['legacy-import-batches', workspaceId],
    queryFn: async () =>
      (await api.get(`/burial-chama/chama/${workspaceId}/legacy-imports`)).data?.data || [],
    enabled: Boolean(workspaceId) && !batchId,
  });

  const detailQuery = useQuery({
    queryKey: ['legacy-import-batch', batchId],
    queryFn: async () =>
      (await api.get(`/burial-chama/legacy-imports/${batchId}`)).data?.data,
    enabled: Boolean(batchId),
  });

  const membersQuery = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: async () => {
      const res = await api.get(`/chamas/${workspaceId}/members`);
      const data = res.data?.data;
      if (Array.isArray(data)) return data;
      if (Array.isArray(data?.members)) return data.members;
      if (Array.isArray(data?.data)) return data.data;
      return [];
    },
    enabled: Boolean(workspaceId && importTarget),
    staleTime: 60_000,
  });
  const importableMembers = (membersQuery.data || []).filter(
    (m) => !['suspended', 'removed'].includes(m?.status)
  );

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['legacy-import-batches', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['legacy-import-batch', batchId] });
  };

  const createMutation = useMutation({
    mutationFn: async () =>
      (await api.post(`/burial-chama/chama/${workspaceId}/legacy-imports`, {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        source_type: form.source_type,
      })).data?.data,
    onSuccess: (batch) => {
      toast.success('Import batch created');
      setCreateOpen(false);
      setForm({ name: '', description: '', source_type: 'mixed' });
      invalidate();
      if (batch?._id) navigate(`legacy-imports/${batch._id}`);
    },
    onError: (e) => toast.error(e?.response?.data?.message || 'Could not create the batch'),
  });

  const recordAction = useMutation({
    mutationFn: async ({ recordId, payload }) =>
      api.put(`/burial-chama/legacy-imports/${batchId}/records/${recordId}`, payload),
    onSuccess: invalidate,
    onError: (e) => toast.error(e?.response?.data?.message || 'Action failed'),
  });

  const importMutation = useMutation({
    mutationFn: async ({ recordId, membershipId }) =>
      api.post(`/burial-chama/legacy-imports/${batchId}/records/${recordId}/import`, { membership_id: membershipId }),
    onSuccess: () => {
      toast.success('Record imported');
      setImportTarget(null);
      setImportMembershipId('');
      invalidate();
    },
    onError: (e) => toast.error(e?.response?.data?.message || 'Import failed'),
  });

  const completeMutation = useMutation({
    mutationFn: async () => api.post(`/burial-chama/legacy-imports/${batchId}/complete`),
    onSuccess: () => { toast.success('Batch completed'); invalidate(); },
    onError: (e) => toast.error(e?.response?.data?.message || 'Could not complete the batch'),
  });

  const batches = listQuery.data || [];
  const detail = detailQuery.data;
  const batch = detail?.batch;
  const records = useMemo(() => detail?.records || [], [detail]);
  const closed = batch?.status === 'completed' || batch?.status === 'cancelled';
  const pendingLeft = records.filter((r) => ['pending_review', 'verified'].includes(r.status)).length;

  if (batchId) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('..')}
            className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
            aria-label="Back to import batches"
          >
            <ArrowLeft size={17} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-950">{batch?.name || 'Import batch'}</h1>
            <p className="text-sm text-slate-500">
              {batch ? `${humanize(batch.source_type)} · ${humanize(batch.status)}` : 'Loading…'}
            </p>
          </div>
        </div>

        <Card className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-slate-800">
              {batch?.record_counts?.total ?? records.length} records ·{' '}
              {batch?.record_counts?.imported ?? 0} imported ·{' '}
              {(batch?.record_counts?.pending ?? 0) + (batch?.record_counts?.verified ?? 0)} awaiting ·{' '}
              {batch?.record_counts?.rejected ?? 0} rejected
            </p>
            {canManage && !closed && pendingLeft === 0 && records.length > 0 && (
              <Button
                onClick={() => completeMutation.mutate()}
                loading={completeMutation.isPending}
                className="inline-flex items-center gap-2"
              >
                <CheckCircle2 size={16} /> Complete batch
              </Button>
            )}
          </div>
          {batch?.description && <p className="mt-2 text-sm text-slate-500">{batch.description}</p>}
        </Card>

        {detailQuery.isLoading ? (
          <Card className="p-8 text-center text-sm text-slate-500">Loading records…</Card>
        ) : records.length === 0 ? (
          <Card className="p-8 text-center">
            <Archive className="mx-auto mb-3 text-slate-300" size={36} />
            <p className="font-semibold text-slate-800">No records yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Records can be added from the mobile app while digitizing the register, or added here by an official.
            </p>
          </Card>
        ) : (
          <div className="grid gap-4">
            {records.map((record) => {
              const status = RECORD_STATUS[record.status] || RECORD_STATUS.pending_review;
              return (
                <Card key={record._id} className="p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    {record.image_url && (
                      <a href={record.image_url} target="_blank" rel="noreferrer" className="shrink-0">
                        <img
                          src={record.image_url}
                          alt={`Register page for ${record.member_name}`}
                          className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
                        />
                      </a>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-slate-900">{record.member_name}</h3>
                        <Badge config={status} />
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {[
                          record.phone,
                          humanize(record.relationship),
                          record.national_id_last4 ? `ID ••••${record.national_id_last4}` : null,
                          record.page_number ? `Page ${record.page_number}` : null,
                        ].filter(Boolean).join(' · ')}
                      </p>
                      {record.rejection_reason && (
                        <p className="mt-1 text-sm text-rose-600">{record.rejection_reason}</p>
                      )}
                      {record.notes && <p className="mt-1 text-sm text-slate-600">{record.notes}</p>}
                      {record.raw_text && (
                        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs italic text-slate-500">
                          “{record.raw_text}”
                        </p>
                      )}
                    </div>
                  </div>

                  {canManage && !closed && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                      {record.status === 'pending_review' && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => recordAction.mutate({ recordId: record._id, payload: { action: 'verify' } })}
                            loading={recordAction.isPending}
                            className="inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 size={14} /> Verify
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => { setRejectTarget(record); setRejectReason(''); }}
                            className="inline-flex items-center gap-1.5"
                          >
                            <X size={14} /> Reject
                          </Button>
                        </>
                      )}
                      {record.status === 'verified' && (
                        <Button
                          size="sm"
                          onClick={() => { setImportTarget(record); setImportMembershipId(''); }}
                          className="inline-flex items-center gap-1.5"
                        >
                          <Upload size={14} /> Import to member
                        </Button>
                      )}
                      {['verified', 'rejected', 'duplicate'].includes(record.status) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => recordAction.mutate({ recordId: record._id, payload: { action: 'reopen' } })}
                          loading={recordAction.isPending}
                          className="inline-flex items-center gap-1.5"
                        >
                          <RotateCcw size={14} /> Send back to review
                        </Button>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}

        {/* Reject reason */}
        <Dialog
          open={Boolean(rejectTarget)}
          onClose={() => setRejectTarget(null)}
          title="Reject record"
          description={rejectTarget ? `${rejectTarget.member_name} will be sent back with your reason.` : ''}
          icon={X}
        >
          <div className="space-y-4">
            <Field label="Reason (optional)">
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="e.g. Name does not match the register photo"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
              <Button
                variant="danger"
                loading={recordAction.isPending}
                onClick={() => {
                  const target = rejectTarget;
                  setRejectTarget(null);
                  if (target) recordAction.mutate({ recordId: target._id, payload: { action: 'reject', reason: rejectReason.trim() || undefined } });
                }}
              >
                Reject record
              </Button>
            </div>
          </div>
        </Dialog>

        {/* Import: pick membership */}
        <Dialog
          open={Boolean(importTarget)}
          onClose={() => setImportTarget(null)}
          title="Import record"
          description={importTarget ? `Link ${importTarget.member_name} to an existing chama member.` : ''}
          icon={Users}
          size="lg"
        >
          <div className="space-y-4">
            {membersQuery.isLoading ? (
              <p className="py-6 text-center text-sm text-slate-500">Loading members…</p>
            ) : importableMembers.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No active members to import into.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {importableMembers.map((m) => {
                  const mid = String(m?._id || m?.id || '');
                  const selected = mid === importMembershipId;
                  return (
                    <button
                      key={mid}
                      type="button"
                      onClick={() => setImportMembershipId(mid)}
                      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${selected ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">{memberLabel(m)}</span>
                        <span className="block text-xs text-slate-500">
                          {humanize(m?.role)}{m?.phone || m?.user_id?.phone ? ` · ${m?.phone || m?.user_id?.phone}` : ''}
                        </span>
                      </span>
                      {selected && <CheckCircle2 size={18} className="shrink-0 text-blue-600" />}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setImportTarget(null)}>Cancel</Button>
              <Button
                disabled={!importMembershipId}
                loading={importMutation.isPending}
                onClick={() => importTarget && importMutation.mutate({ recordId: importTarget._id, membershipId: importMembershipId })}
              >
                Import record
              </Button>
            </div>
          </div>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-950">Legacy imports</h1>
          <p className="text-sm text-slate-500">
            Digitize paper registers — batches are filled on mobile, reviewed here.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-2">
            <Archive size={16} /> New batch
          </Button>
        )}
      </div>

      {listQuery.isLoading ? (
        <Card className="p-8 text-center text-sm text-slate-500">Loading batches…</Card>
      ) : batches.length === 0 ? (
        <Card className="p-10 text-center">
          <Archive className="mx-auto mb-3 text-slate-300" size={40} />
          <p className="font-semibold text-slate-800">No import batches yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Create a batch, then use the mobile app to photograph register pages and capture member rows.
            Verified records can be imported into memberships from here.
          </p>
          {canManage && (
            <Button onClick={() => setCreateOpen(true)} className="mt-4 inline-flex items-center gap-2">
              <Archive size={16} /> New batch
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid gap-4">
          {batches.map((b) => {
            const status = STATUS[b.status] || STATUS.draft;
            const counts = b.record_counts || {};
            return (
              <button
                key={b._id}
                type="button"
                onClick={() => navigate(`legacy-imports/${b._id}`)}
                className="text-left"
              >
                <Card className="p-5 transition hover:border-blue-300 hover:shadow-md">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{b.name}</h3>
                    <Badge config={status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{humanize(b.source_type)}</p>
                  <p className="mt-2 text-sm font-medium text-slate-700">
                    {counts.total ?? 0} records · {counts.imported ?? 0} imported ·{' '}
                    {(counts.pending ?? 0) + (counts.verified ?? 0)} awaiting review · {counts.rejected ?? 0} rejected
                  </p>
                  {b.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{b.description}</p>}
                </Card>
              </button>
            );
          })}
        </div>
      )}

      {/* New batch */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New import batch"
        description="Group the register pages and rows you are digitizing."
        icon={Archive}
      >
        <form
          onSubmit={(e) => { e.preventDefault(); if (form.name.trim()) createMutation.mutate(); }}
          className="space-y-4"
        >
          <Field label="Batch name">
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Main register 2024"
              required
              maxLength={200}
            />
          </Field>
          <Field label="Source">
            <div className="flex flex-wrap gap-2">
              {SOURCE_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setForm({ ...form, source_type: type })}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize transition ${form.source_type === type ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400'}`}
                >
                  {humanize(type)}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Notes (optional)">
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={3}
              maxLength={1000}
              placeholder="Where the register came from, who compiled it…"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending} disabled={!form.name.trim()}>
              Create batch
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
