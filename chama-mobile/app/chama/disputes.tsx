import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { canManageDisputes } from '../../src/permissions/permissions';
import { useDisputeActions, useDisputes } from '../../src/features/disputes/hooks';
import { Dispute, DisputeSubjectType } from '../../src/features/disputes/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const SUBJECT_TYPES: { value: DisputeSubjectType; labelKey: I18nKey }[] = [
  { value: 'loan', labelKey: 'subjLoan' },
  { value: 'contribution', labelKey: 'streamContribution' },
  { value: 'withdrawal', labelKey: 'txWithdrawal' },
  { value: 'payout', labelKey: 'txPayout' },
  { value: 'official_conduct', labelKey: 'subjOfficial' },
  { value: 'other', labelKey: 'subjOther' },
];

// Resolved at render time so the live `colors` proxy picks the active scheme.
function statusColor(status: string): string {
  switch (status) {
    case 'open': return colors.orange;
    case 'investigating': return colors.green;
    case 'resolved': return colors.positive;
    case 'dismissed': return colors.muted;
    default: return colors.muted;
  }
}

function fmtDate(v?: string) {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function DisputesScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  const canManage = canManageDisputes(role, type);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const query = useDisputes(filter === 'open' ? 'open' : undefined);
  const actions = useDisputeActions();

  const [showRaise, setShowRaise] = useState(false);
  const [subjectType, setSubjectType] = useState<DisputeSubjectType>('other');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolving, setResolving] = useState<{ dispute: Dispute; status: 'resolved' | 'dismissed' } | null>(null);
  const [notes, setNotes] = useState('');

  const disputes = useMemo<Dispute[]>(() => query.data?.disputes || [], [query.data]);

  const refresh = () => {
    void query.refetch();
  };

  const submitRaise = () => {
    if (title.trim().length < 3 || description.trim().length < 10) {
      appAlert(t('errDetail'), t('errDetailDesc'));
      return;
    }
    actions.raise.mutate(
      { subjectType, title: title.trim(), description: description.trim() },
      {
        onSuccess: () => {
          setShowRaise(false);
          setTitle('');
          setDescription('');
          setSubjectType('other');
        },
        onError: (e: any) =>
          appAlert(t('errSubmit'), e?.response?.data?.message || e?.message || t('tryAgain')),
      }
    );
  };

  const setStatus = (d: Dispute, status: 'investigating' | 'resolved' | 'dismissed', resolutionNotes?: string) => {
    setBusyId(d.id);
    actions.updateStatus.mutate(
      { id: d.id, status, resolutionNotes },
      {
        onSuccess: () => {
          setBusyId(null);
          setResolving(null);
          setNotes('');
        },
        onError: (e: any) => {
          setBusyId(null);
          appAlert(t('updateFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
        },
      }
    );
  };

  const renderActions = (d: Dispute) => {
    if (!canManage || !['open', 'investigating'].includes(d.status)) return null;
    return (
      <View style={styles.actions}>
        {d.status === 'open' && (
          <Pressable
            style={[styles.actionBtn, { backgroundColor: colors.green + '18' }]}
            onPress={() => setStatus(d, 'investigating')}
            disabled={busyId === d.id}
          >
            <Text style={[styles.actionText, { color: colors.green }]}>{t('investigate')}</Text>
          </Pressable>
        )}
        <Pressable
          style={[styles.actionBtn, { backgroundColor: colors.positive + '18' }]}
          onPress={() => { setNotes(''); setResolving({ dispute: d, status: 'resolved' }); }}
          disabled={busyId === d.id}
        >
          <Text style={[styles.actionText, { color: colors.positive }]}>{t('resolve')}</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: colors.muted + '18' }]}
          onPress={() => { setNotes(''); setResolving({ dispute: d, status: 'dismissed' }); }}
          disabled={busyId === d.id}
        >
          <Text style={[styles.actionText, { color: colors.muted }]}>{t('dismiss')}</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('disputesTitle')} subtitle={t('disputesSub')} />
      <View style={styles.filterRow}>
        {(['open', 'all'] as const).map((f) => (
          <Pressable
            key={f}
            style={[styles.filterChip, filter === f && styles.filterChipActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[styles.filterChipText, filter === f && { color: colors.white }]}>
              {f === 'open' ? t('open') : t('filterAll')}
            </Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <Pressable style={styles.raiseBtn} onPress={() => setShowRaise(true)}>
          <Ionicons name="add" size={16} color={colors.white} />
          <Text style={styles.raiseBtnText}>{t('raise')}</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.green} />}
      >
        {query.isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : query.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('disputesLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={refresh}
          />
        ) : disputes.length === 0 ? (
          <EmptyState
            icon="hammer-outline"
            title={filter === 'open' ? t('noOpenDisputesTitle') : t('noDisputesTitle')}
            description={t('disputesEmptyDesc')}
            actionLabel={t('raiseDispute')}
            onAction={() => setShowRaise(true)}
          />
        ) : (
          disputes.map((d) => {
            const color = statusColor(d.status);
            return (
              <Card key={d.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={[styles.statusDot, { backgroundColor: color }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{d.title}</Text>
                    <Text style={styles.cardSub}>
                      {SUBJECT_TYPES.find((s) => s.value === d.subjectType) ? t(SUBJECT_TYPES.find((s) => s.value === d.subjectType)!.labelKey) : d.subjectType}
                      {' · '}
                      {fmtDate(d.createdAt)}
                      {canManage && d.raisedBy !== 'You' ? ` · ${t('byPrefix', { name: d.raisedBy })}` : ''}
                    </Text>
                  </View>
                  <View style={[styles.chip, { backgroundColor: color + '22' }]}>
                    <Text style={[styles.chipText, { color }]}>{d.status}</Text>
                  </View>
                </View>
                <Text style={styles.description}>{d.description}</Text>
                {d.resolutionNotes ? (
                  <Text style={styles.resolution}>{t('resolutionPrefix', { notes: d.resolutionNotes })}</Text>
                ) : null}
                {busyId === d.id ? (
                  <ActivityIndicator color={colors.green} style={{ marginTop: 8 }} />
                ) : (
                  renderActions(d)
                )}
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Raise dispute */}
      <Modal visible={showRaise} transparent animationType="slide" onRequestClose={() => setShowRaise(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('raiseDispute')}</Text>
            <Text style={styles.modalLabel}>{t('subjectAbout')}</Text>
            <View style={styles.chipWrap}>
              {SUBJECT_TYPES.map((s) => (
                <Pressable
                  key={s.value}
                  style={[styles.subjectChip, subjectType === s.value && styles.subjectChipActive]}
                  onPress={() => setSubjectType(s.value)}
                >
                  <Text style={[styles.subjectChipText, subjectType === s.value && { color: colors.white }]}>
                    {t(s.labelKey)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder={t('titleField')}
              placeholderTextColor="#98a8a0"
              value={title}
              onChangeText={setTitle}
              maxLength={150}
            />
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder={t('describePlaceholder')}
              placeholderTextColor="#98a8a0"
              value={description}
              onChangeText={setDescription}
              multiline
              maxLength={3000}
            />
            <PrimaryButton
              title={actions.raise.isPending ? t('submitting') : t('submitDispute')}
              onPress={submitRaise}
              disabled={actions.raise.isPending}
              loading={actions.raise.isPending}
            />
            <Pressable onPress={() => setShowRaise(false)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Resolve / dismiss notes */}
      <Modal visible={Boolean(resolving)} transparent animationType="fade" onRequestClose={() => setResolving(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {resolving?.status === 'resolved' ? t('resolveDispute') : t('dismissDispute')}
            </Text>
            <Text style={styles.modalLabel}>{t('notesLabel')}</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder={t('notesPlaceholder')}
              placeholderTextColor="#98a8a0"
              value={notes}
              onChangeText={setNotes}
              multiline
              maxLength={3000}
            />
            <PrimaryButton
              title={t('confirm')}
              onPress={() => resolving && setStatus(resolving.dispute, resolving.status, notes.trim() || undefined)}
              loading={busyId !== null}
            />
            <Pressable onPress={() => setResolving(null)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('backLabel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12, alignItems: 'center' },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  filterChipActive: { backgroundColor: c.green, borderColor: c.green },
  filterChipText: { fontSize: 13, fontWeight: '700', color: c.muted },
  raiseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: c.green,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  raiseBtnText: { color: c.white, fontSize: 13, fontWeight: '800' },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40, gap: 12 },
  card: { gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  cardSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  chip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  chipText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  description: { fontSize: 13, color: c.ink, lineHeight: 19 },
  resolution: { fontSize: 12, color: c.positive, fontWeight: '600', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, minHeight: 40, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalLabel: { fontSize: 13, fontWeight: '600', color: c.muted },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
    backgroundColor: '#fff',
  },
  textArea: { minHeight: 90, textAlignVertical: 'top' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subjectChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  subjectChipActive: { backgroundColor: c.green, borderColor: c.green },
  subjectChipText: { fontSize: 12, fontWeight: '700', color: c.muted },
}));
