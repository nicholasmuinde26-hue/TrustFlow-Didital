import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../../../src/api/client';
import { useAuth } from '../../../src/auth/AuthContext';
import { useWorkspace } from '../../../src/workspace/WorkspaceContext';
import { burialApi, LegacyImportRecord } from '../../../src/features/burial/api';
import { useLegacyImportAction, useLegacyImportBatch } from '../../../src/features/burial/hooks';
import ScreenHeader from '../../../src/components/ScreenHeader';
import { SkeletonListItem } from '../../../src/components/LoadingSkeleton';
import EmptyState from '../../../src/components/EmptyState';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../../../src/components/ui';
import { useI18n } from '../../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../../src/theme/tokens';

const RELATIONSHIPS = [
  'self', 'spouse', 'child', 'parent', 'parent_in_law', 'sibling',
  'grandparent', 'grandchild', 'uncle', 'aunt', 'niece', 'nephew',
  'cousin', 'guardian', 'other',
];

const RECORD_STATUS_COLORS: Record<string, string> = {
  pending_review: colors.orange,
  verified: colors.green,
  rejected: colors.red,
  imported: colors.green,
  duplicate: colors.red,
};

const humanize = (value?: string | null) =>
  String(value || '—').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

const memberLabel = (m: any): string => {
  const u = m?.user_id;
  if (!u) return m?.name || m?.full_name || 'Member';
  return (
    [u.first_name, u.last_name].filter(Boolean).join(' ') ||
    u.name ||
    [u.firstName, u.lastName].filter(Boolean).join(' ') ||
    'Member'
  );
};

export default function LegacyImportBatchScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const { role } = useWorkspace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workspaceId = workspace?._id || workspace?.id;
  const batchQuery = useLegacyImportBatch(String(id));
  const importAction = useLegacyImportAction(String(id));

  const [addOpen, setAddOpen] = useState(false);
  const [recordForm, setRecordForm] = useState({
    member_name: '', phone: '', relationship: 'other', national_id: '',
    page_number: '', notes: '', raw_text: '',
  });
  const [rejectTarget, setRejectTarget] = useState<LegacyImportRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [importTarget, setImportTarget] = useState<LegacyImportRecord | null>(null);
  const [importMembershipId, setImportMembershipId] = useState('');

  const detail = batchQuery.data;
  const batch = detail?.batch;
  const records = useMemo(() => detail?.records || [], [detail]);
  const closed = batch?.status === 'completed' || batch?.status === 'cancelled';
  const canManage = ['chairperson', 'treasurer', 'secretary'].includes(role);

  const membersQuery = useQuery({
    queryKey: ['members', workspaceId],
    enabled: Boolean(workspaceId && importTarget),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/chamas/${workspaceId}/members`));
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.members)) return res.members;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 60_000,
  });
  const importableMembers = (membersQuery.data || []).filter((m: any) => m?.status !== 'suspended' && m?.status !== 'removed');

  const run = (fn: () => Promise<unknown>, successMsg?: string) => {
    importAction.mutate(fn, {
      onSuccess: () => { if (successMsg) appAlert(t('actionDone'), successMsg); },
      onError: (e: any) => appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || ''),
    });
  };

  const submitRecord = () => {
    if (!recordForm.member_name.trim() || importAction.isPending) return;
    run(
      () => burialApi.addLegacyImportRecord(String(id), {
        member_name: recordForm.member_name.trim(),
        phone: recordForm.phone.trim() || undefined,
        relationship: recordForm.relationship,
        national_id: recordForm.national_id.trim() || undefined,
        page_number: recordForm.page_number.trim() ? Number(recordForm.page_number) : undefined,
        notes: recordForm.notes.trim() || undefined,
        raw_text: recordForm.raw_text.trim() || undefined,
      }),
      t('recordAdded')
    );
    setAddOpen(false);
    setRecordForm({ member_name: '', phone: '', relationship: 'other', national_id: '', page_number: '', notes: '', raw_text: '' });
  };

  const submitImport = () => {
    if (!importTarget || !importMembershipId) return;
    run(
      () => burialApi.importLegacyRecord(String(id), importTarget._id, importMembershipId),
      t('recordImported')
    );
    setImportTarget(null);
    setImportMembershipId('');
  };

  const pendingLeft = records.filter((r) => ['pending_review', 'verified'].includes(r.status)).length;

  return (
    <Screen>
      <ScreenHeader title={batch?.name || t('legacyImports')} subtitle={humanize(batch?.status)} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={batchQuery.isRefetching} onRefresh={() => { void batchQuery.refetch(); }} tintColor={colors.green} />
        }
      >
        {batchQuery.isLoading ? (
          <Card><SkeletonListItem /><SkeletonListItem /><SkeletonListItem /></Card>
        ) : batchQuery.isError || !batch ? (
          <EmptyState icon="cloud-offline-outline" title={t('checkConnection')} actionLabel={t('retry')} onAction={() => batchQuery.refetch()} />
        ) : (
          <>
            <Card style={styles.summaryCard}>
              <Text style={styles.countsText}>
                {t('importCountsDetail', {
                  total: batch.record_counts?.total ?? records.length,
                  imported: batch.record_counts?.imported ?? 0,
                  pending: (batch.record_counts?.pending ?? 0) + (batch.record_counts?.verified ?? 0),
                  rejected: batch.record_counts?.rejected ?? 0,
                })}
              </Text>
              {batch.description ? <Text style={styles.batchDesc}>{batch.description}</Text> : null}
              {canManage && !closed && pendingLeft === 0 && records.length > 0 && (
                <Pressable
                  style={styles.completeBtn}
                  disabled={importAction.isPending}
                  onPress={() => run(() => burialApi.completeLegacyImportBatch(String(id)), t('batchClosed'))}
                >
                  <Ionicons name="checkmark-done-outline" size={16} color={colors.green} />
                  <Text style={styles.completeBtnText}>{t('completeBatch')}</Text>
                </Pressable>
              )}
            </Card>

            {canManage && !closed && (
              <Pressable style={styles.addRecordBtn} onPress={() => setAddOpen(true)}>
                <Ionicons name="add-circle-outline" size={18} color={colors.green} />
                <Text style={styles.addRecordText}>{t('addRecord')}</Text>
              </Pressable>
            )}

            {records.length === 0 ? (
              <EmptyState icon="document-text-outline" title={t('noRecordsYet')} description={t('noRecordsYetDesc')} />
            ) : (
              records.map((record) => {
                const statusColor = RECORD_STATUS_COLORS[record.status] || colors.muted;
                return (
                  <Card key={record._id} style={styles.recordCard}>
                    <View style={styles.recordTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.recordName}>{record.member_name}</Text>
                        <Text style={styles.recordMeta}>
                          {[
                            record.phone,
                            humanize(record.relationship),
                            record.national_id_last4 ? `ID ••••${record.national_id_last4}` : null,
                            record.page_number ? `p.${record.page_number}` : null,
                          ].filter(Boolean).join(' · ')}
                        </Text>
                        {record.rejection_reason ? (
                          <Text style={styles.recordReason}>{record.rejection_reason}</Text>
                        ) : null}
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: `${statusColor}20` }]}>
                        <Text style={[styles.statusText, { color: statusColor }]}>{humanize(record.status)}</Text>
                      </View>
                    </View>

                    {canManage && !closed && record.status === 'pending_review' && (
                      <View style={styles.recordActions}>
                        <Pressable
                          style={[styles.actionChip, { backgroundColor: `${colors.green}18` }]}
                          disabled={importAction.isPending}
                          onPress={() => run(() => burialApi.updateLegacyImportRecord(String(id), record._id, { action: 'verify' }), t('recordVerified'))}
                        >
                          <Ionicons name="checkmark" size={13} color={colors.green} />
                          <Text style={[styles.actionChipText, { color: colors.green }]}>{t('verifyRecord')}</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.actionChip, { backgroundColor: `${colors.red}18` }]}
                          onPress={() => { setRejectTarget(record); setRejectReason(''); }}
                        >
                          <Ionicons name="close" size={13} color={colors.red} />
                          <Text style={[styles.actionChipText, { color: colors.red }]}>{t('rejectRecord')}</Text>
                        </Pressable>
                      </View>
                    )}

                    {canManage && !closed && record.status === 'verified' && (
                      <View style={styles.recordActions}>
                        <Pressable
                          style={[styles.actionChip, { backgroundColor: `${colors.green}18` }]}
                          onPress={() => { setImportTarget(record); setImportMembershipId(''); }}
                        >
                          <Ionicons name="download-outline" size={13} color={colors.green} />
                          <Text style={[styles.actionChipText, { color: colors.green }]}>{t('importRecord')}</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.actionChip, { backgroundColor: `${colors.muted}18` }]}
                          disabled={importAction.isPending}
                          onPress={() => run(() => burialApi.updateLegacyImportRecord(String(id), record._id, { action: 'reject' }), undefined)}
                        >
                          <Text style={[styles.actionChipText, { color: colors.muted }]}>{t('sendBack')}</Text>
                        </Pressable>
                      </View>
                    )}

                    {canManage && !closed && ['rejected', 'duplicate'].includes(record.status) && (
                      <View style={styles.recordActions}>
                        <Pressable
                          style={[styles.actionChip, { backgroundColor: `${colors.muted}18` }]}
                          disabled={importAction.isPending}
                          onPress={() => run(() => burialApi.updateLegacyImportRecord(String(id), record._id, { action: 'reopen' }), undefined)}
                        >
                          <Ionicons name="refresh-outline" size={13} color={colors.muted} />
                          <Text style={[styles.actionChipText, { color: colors.muted }]}>{t('reopenRecord')}</Text>
                        </Pressable>
                      </View>
                    )}
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      {/* Add record */}
      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              <View style={styles.modalCard}>
                <Text style={styles.modalTitle}>{t('addRecord')}</Text>
                <TextInput style={styles.input} placeholder={t('recordNamePh')} placeholderTextColor={colors.muted} value={recordForm.member_name} onChangeText={(v) => setRecordForm((f) => ({ ...f, member_name: v }))} maxLength={200} />
                <View style={styles.formRow}>
                  <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('phonePh')} placeholderTextColor={colors.muted} value={recordForm.phone} onChangeText={(v) => setRecordForm((f) => ({ ...f, phone: v }))} keyboardType="phone-pad" maxLength={20} />
                  <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('nationalIdPh')} placeholderTextColor={colors.muted} value={recordForm.national_id} onChangeText={(v) => setRecordForm((f) => ({ ...f, national_id: v }))} maxLength={20} />
                </View>
                <Text style={styles.fieldLabel}>{t('relationshipLabel')}</Text>
                <View style={styles.chipWrap}>
                  {RELATIONSHIPS.map((rel) => (
                    <Pressable
                      key={rel}
                      style={[styles.chip, recordForm.relationship === rel && { backgroundColor: colors.green, borderColor: colors.green }]}
                      onPress={() => setRecordForm((f) => ({ ...f, relationship: rel }))}
                    >
                      <Text style={[styles.chipText, recordForm.relationship === rel && { color: colors.white }]}>{humanize(rel)}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.formRow}>
                  <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('pageNumberPh')} placeholderTextColor={colors.muted} value={recordForm.page_number} onChangeText={(v) => setRecordForm((f) => ({ ...f, page_number: v }))} keyboardType="number-pad" maxLength={6} />
                </View>
                <TextInput style={styles.input} placeholder={t('recordNotesPh')} placeholderTextColor={colors.muted} value={recordForm.notes} onChangeText={(v) => setRecordForm((f) => ({ ...f, notes: v }))} maxLength={1000} />
                <TextInput style={[styles.input, styles.textArea]} placeholder={t('rawTextPh')} placeholderTextColor={colors.muted} value={recordForm.raw_text} onChangeText={(v) => setRecordForm((f) => ({ ...f, raw_text: v }))} multiline maxLength={4000} />
                <PrimaryButton title={t('addRecord')} disabled={!recordForm.member_name.trim() || importAction.isPending} loading={importAction.isPending} onPress={submitRecord} />
                <Pressable onPress={() => setAddOpen(false)} style={{ marginTop: 12, alignItems: 'center' }}>
                  <Text style={styles.modalCancel}>{t('cancel')}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reject reason */}
      <Modal visible={Boolean(rejectTarget)} transparent animationType="fade" onRequestClose={() => setRejectTarget(null)}>
        <View style={styles.modalBackdropCenter}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('rejectRecord')}</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder={t('rejectReasonPh')}
              placeholderTextColor={colors.muted}
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
              maxLength={500}
            />
            <PrimaryButton
              title={t('confirm')}
              disabled={importAction.isPending}
              loading={importAction.isPending}
              onPress={() => {
                const target = rejectTarget;
                setRejectTarget(null);
                if (target) run(() => burialApi.updateLegacyImportRecord(String(id), target._id, { action: 'reject', reason: rejectReason.trim() }), undefined);
              }}
            />
            <Pressable onPress={() => setRejectTarget(null)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Import: pick membership */}
      <Modal visible={Boolean(importTarget)} transparent animationType="slide" onRequestClose={() => setImportTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('importRecord')}</Text>
            <Text style={styles.modalSub}>
              {importTarget ? `${importTarget.member_name} → ${t('chooseMember')}` : ''}
            </Text>
            {membersQuery.isLoading ? (
              <SkeletonListItem />
            ) : importableMembers.length === 0 ? (
              <Text style={styles.modalSub}>{t('noMembersToImport')}</Text>
            ) : (
              <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
                {importableMembers.map((m: any) => {
                  const mid = String(m?._id || m?.id || '');
                  const selected = mid === importMembershipId;
                  return (
                    <Pressable
                      key={mid}
                      style={[styles.memberRow, selected && { borderColor: colors.green, backgroundColor: `${colors.green}10` }]}
                      onPress={() => setImportMembershipId(mid)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberName}>{memberLabel(m)}</Text>
                        <Text style={styles.memberMeta}>{humanize(m?.role)}{m?.phone || m?.user_id?.phone ? ` · ${m?.phone || m?.user_id?.phone}` : ''}</Text>
                      </View>
                      {selected && <Ionicons name="checkmark-circle" size={18} color={colors.green} />}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <PrimaryButton title={t('importRecord')} disabled={!importMembershipId || importAction.isPending} loading={importAction.isPending} onPress={submitImport} />
            <Pressable onPress={() => setImportTarget(null)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  summaryCard: { gap: 6 },
  countsText: { fontSize: 13, fontWeight: '700', color: c.ink },
  batchDesc: { fontSize: 12, color: c.muted },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: c.green,
    borderRadius: 12,
    paddingVertical: 11,
    marginTop: 6,
  },
  completeBtnText: { color: c.green, fontSize: 13, fontWeight: '800' },
  addRecordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: c.green,
    borderRadius: 14,
    paddingVertical: 13,
  },
  addRecordText: { color: c.green, fontSize: 14, fontWeight: '800' },
  recordCard: { gap: 8 },
  recordTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  recordName: { fontSize: 14, fontWeight: '800', color: c.ink },
  recordMeta: { fontSize: 11, color: c.muted, marginTop: 2 },
  recordReason: { fontSize: 11, color: c.red, marginTop: 3 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  statusText: { fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  recordActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  actionChipText: { fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalBackdropCenter: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  modalScroll: { flexGrow: 1, justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalSub: { fontSize: 13, color: c.muted },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: c.muted, marginTop: 4 },
  formRow: { flexDirection: 'row', gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: c.white },
  chipText: { fontSize: 12, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
    backgroundColor: c.white,
  },
  textArea: { minHeight: 72, textAlignVertical: 'top' },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  memberName: { fontSize: 14, fontWeight: '700', color: c.ink },
  memberMeta: { fontSize: 11, color: c.muted, marginTop: 1, textTransform: 'capitalize' },
}));
