import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, Field, formatKes, Label, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import {
  useBankAccounts,
  useFinanceOpsActions,
  useReconciliationSession,
  useReconciliationSessions,
} from '../src/features/finance/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const LINE_STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  unmatched: { bg: '#FFF4E0', fg: '#B45309' },
  matched: { bg: '#E7F6EC', fg: '#15803D' },
  ignored: { bg: '#F1F5F9', fg: '#64748B' },
};

function money(n: any): string {
  return formatKes(Number(n || 0));
}

function SessionDetail({ sessionId, actions }: { sessionId: string; actions: ReturnType<typeof useFinanceOpsActions> }) {
  const { t } = useI18n();
  const { data, isLoading, refetch } = useReconciliationSession(sessionId);
  const session = data?.session || data || {};
  const lines = session?.lines || data?.lines || [];
  const status = String(session?.status || 'in_progress').toLowerCase();
  const open = ['in_progress', 'open', 'draft'].includes(status);

  if (isLoading) return <LoadingSkeleton />;

  const unmatched = lines.filter((l: any) => (l.status || 'unmatched') === 'unmatched');

  return (
    <View style={detailStyles.wrap}>
      <View style={detailStyles.metaRow}>
        <Text style={detailStyles.meta}>
          {session?.period_start ? `${String(session.period_start).slice(0, 10)} → ${String(session.period_end || '').slice(0, 10)}` : ''}
        </Text>
        {session?.variance != null && (
          <Text style={[detailStyles.meta, { color: Number(session.variance) !== 0 ? colors.red : colors.green, fontWeight: '800' }]}>
            {t('reconVariance')}: {money(session.variance)}
          </Text>
        )}
      </View>

      {open && (
        <View style={detailStyles.btnRow}>
          <DetailBtn
            label={t('reconAutoMatch')}
            icon="flash-outline"
            loading={actions.autoMatch.isPending}
            onPress={() =>
              void actions.autoMatch
                .mutateAsync(sessionId)
                .then((r: any) => toastApi.success(t('reconAutoMatchDone', { count: String(r?.matched ?? r?.data?.matched ?? '') })))
                .catch((e: any) => appAlert(t('reconFailed'), e?.response?.data?.message || e?.message || t('tryAgain')))
            }
          />
          <DetailBtn
            label={t('reconComplete')}
            icon="checkmark-done-outline"
            primary
            loading={actions.completeSession.isPending}
            onPress={() =>
              void actions.completeSession
                .mutateAsync({ sessionId })
                .then(() => toastApi.success(t('reconCompleted')))
                .catch((e: any) => {
                  const msg = e?.response?.data?.message || e?.message || '';
                  if (/unmatched|force/i.test(msg)) {
                    appAlert(t('reconIncomplete'), msg, [
                      { text: t('cancelLabel'), style: 'cancel' },
                      {
                        text: t('reconForceComplete'),
                        style: 'destructive',
                        onPress: () =>
                          void actions.completeSession
                            .mutateAsync({ sessionId, force: true })
                            .then(() => { toastApi.success(t('reconCompleted')); void refetch(); })
                            .catch((e2: any) => appAlert(t('reconFailed'), e2?.response?.data?.message || e2?.message || t('tryAgain'))),
                      },
                    ]);
                  } else {
                    appAlert(t('reconFailed'), msg || t('tryAgain'));
                  }
                })
            }
          />
        </View>
      )}

      {lines.length === 0 ? (
        <Text style={detailStyles.empty}>{t('reconNoLines')}</Text>
      ) : (
        lines.map((line: any) => {
          const ls = String(line.status || 'unmatched').toLowerCase();
          const tone = LINE_STATUS_TONE[ls] || LINE_STATUS_TONE.unmatched;
          return (
            <View key={line._id} style={detailStyles.lineRow}>
              <View style={{ flex: 1 }}>
                <Text style={detailStyles.lineDesc} numberOfLines={1}>{line.description || line.reference || '—'}</Text>
                <Text style={detailStyles.lineSub}>
                  {[line.date ? String(line.date).slice(0, 10) : '', line.direction].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Text style={[detailStyles.lineAmt, { color: line.direction === 'credit' || Number(line.amount) > 0 ? colors.green : colors.red }]}>
                {money(line.amount)}
              </Text>
              <View style={[detailStyles.lineChip, { backgroundColor: tone.bg }]}>
                <Text style={[detailStyles.lineChipText, { color: tone.fg }]}>{ls}</Text>
              </View>
              {open && ls === 'matched' && (
                <Pressable
                  onPress={() => void actions.unmatchLine.mutateAsync({ sessionId, lineId: String(line._id) })}
                  hitSlop={6}
                  accessibilityRole="button"
                >
                  <Ionicons name="unlink-outline" size={15} color={colors.muted} />
                </Pressable>
              )}
              {open && ls === 'unmatched' && (
                <Pressable
                  onPress={() =>
                    void actions.ignoreLine
                      .mutateAsync({ sessionId, lineId: String(line._id) })
                      .then(() => toastApi.success(t('reconLineIgnored')))
                      .catch((e: any) => appAlert(t('reconFailed'), e?.response?.data?.message || e?.message || t('tryAgain')))
                  }
                  hitSlop={6}
                  accessibilityRole="button"
                >
                  <Ionicons name="eye-off-outline" size={15} color={colors.muted} />
                </Pressable>
              )}
            </View>
          );
        })
      )}
      {unmatched.length > 0 && open && (
        <Text style={detailStyles.note}>{t('reconUnmatchedNote', { count: String(unmatched.length) })}</Text>
      )}
    </View>
  );
}

function DetailBtn({ label, icon, onPress, loading, primary }: { label: string; icon: any; onPress: () => void; loading?: boolean; primary?: boolean }) {
  return (
    <Pressable
      style={({ pressed }) => [detailStyles.btn, primary && detailStyles.btnPrimary, pressed && { opacity: 0.85 }]}
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
    >
      <Ionicons name={icon} size={14} color={primary ? '#fff' : colors.green} />
      <Text style={[detailStyles.btnText, primary && { color: '#fff' }]}>{loading ? '…' : label}</Text>
    </Pressable>
  );
}

const detailStyles = StyleSheet.create({
  wrap: { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 10, gap: 6 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  meta: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  btnRow: { flexDirection: 'row', gap: 8, marginVertical: 4 },
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10,
    borderWidth: 1, borderColor: '#05966955', backgroundColor: '#fff',
  },
  btnPrimary: { backgroundColor: '#059669', borderColor: '#059669' },
  btnText: { fontSize: 12, fontWeight: '800', color: '#059669' },
  empty: { fontSize: 12, color: '#64748B', fontStyle: 'italic', paddingVertical: 8 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  lineDesc: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  lineSub: { fontSize: 11, color: '#64748B', marginTop: 1, textTransform: 'capitalize' },
  lineAmt: { fontSize: 13, fontWeight: '800' },
  lineChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 100 },
  lineChipText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  note: { fontSize: 11, color: '#B45309', fontWeight: '600', marginTop: 4 },
});

export default function ReconciliationScreen() {
  const { t } = useI18n();
  const { isOfficial } = useWorkspace();
  const { data, isLoading, isRefetching, refetch, isError } = useReconciliationSessions();
  const bankAccountsQuery = useBankAccounts();
  const actions = useFinanceOpsActions();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [bankAccountId, setBankAccountId] = useState<string | null>(null);
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [opening, setOpening] = useState('');
  const [closing, setClosing] = useState('');
  const [notes, setNotes] = useState('');

  const sessions = Array.isArray(data) ? data : [];
  const bankAccounts = useMemo(() => (Array.isArray(bankAccountsQuery.data) ? bankAccountsQuery.data.filter((b: any) => b.status !== 'inactive') : []), [bankAccountsQuery.data]);

  const submit = async () => {
    if (!bankAccountId) return appAlert(t('reconPickBank'), t('reconPickBankSub'));
    if (!periodStart || !periodEnd) return appAlert(t('reconDatesRequired'), t('reconDatesRequiredSub'));
    try {
      await actions.createSession.mutateAsync({
        bankAccountId,
        periodStart,
        periodEnd,
        openingBalance: Number(opening || 0),
        closingBalance: Number(closing || 0),
        notes: notes.trim() || undefined,
      });
      toastApi.success(t('reconCreated'));
      setModalOpen(false);
      setBankAccountId(null); setPeriodStart(''); setPeriodEnd(''); setOpening(''); setClosing(''); setNotes('');
    } catch (e: any) {
      appAlert(t('reconFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('reconciliation')} subtitle={t('reconciliationSub')} />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.green} />}
      >
        {isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void refetch()} />
        ) : sessions.length === 0 ? (
          <EmptyState icon="git-compare-outline" title={t('reconEmpty')} description={t('reconEmptyDesc')} />
        ) : (
          sessions.map((s: any) => {
            const open = expandedId === String(s._id);
            const bank = s.bank_account_id;
            const bankName = bank && typeof bank === 'object' ? `${bank.bank_name} ${bank.masked_account_number || bank.account_name || ''}` : '';
            return (
              <Card key={s._id} style={styles.card}>
                <Pressable style={styles.cardHead} onPress={() => setExpandedId(open ? null : String(s._id))} accessibilityRole="button">
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{bankName || t('reconFallback')}</Text>
                    <Text style={styles.cardSub}>
                      {[s.period_start ? `${String(s.period_start).slice(0, 10)} → ${String(s.period_end || '').slice(0, 10)}` : '', `${(s.lines || []).length} ${t('reconLines')}`].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <View style={[styles.statusChip, { backgroundColor: s.status === 'completed' ? '#E7F6EC' : '#FFF4E0' }]}>
                    <Text style={[styles.statusText, { color: s.status === 'completed' ? '#15803D' : '#B45309' }]}>
                      {String(s.status || 'in_progress').replace(/_/g, ' ')}
                    </Text>
                  </View>
                  <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
                </Pressable>
                {open && <SessionDetail sessionId={String(s._id)} actions={actions} />}
              </Card>
            );
          })
        )}

        {isOfficial && (
          <Pressable style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.9 }]} onPress={() => setModalOpen(true)} accessibilityRole="button">
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.addBtnText}>{t('reconNew')}</Text>
          </Pressable>
        )}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{t('reconNew')}</Text>
                  <Text style={styles.modalSub}>{t('reconNewSub')}</Text>
                </View>
                <Pressable onPress={() => setModalOpen(false)} hitSlop={10} accessibilityRole="button">
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
                <View>
                  <Label>{t('reconBankLabel')}</Label>
                  <View style={styles.chipWrap}>
                    {bankAccounts.map((b: any) => {
                      const active = bankAccountId === String(b._id);
                      return (
                        <Pressable key={b._id} style={[styles.chip, active && styles.chipActive]} onPress={() => setBankAccountId(String(b._id))} accessibilityRole="button">
                          <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                            {b.bank_name} {b.masked_account_number || ''}
                          </Text>
                        </Pressable>
                      );
                    })}
                    {bankAccounts.length === 0 && <Text style={styles.chipEmpty}>{t('reconNoBanks')}</Text>}
                  </View>
                </View>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <Field label={t('reconPeriodStart')} value={periodStart} onChangeText={setPeriodStart} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label={t('reconPeriodEnd')} value={periodEnd} onChangeText={setPeriodEnd} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
                  </View>
                </View>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <Field label={t('reconOpening')} value={opening} onChangeText={setOpening} placeholder="0" keyboardType="numeric" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label={t('reconClosing')} value={closing} onChangeText={setClosing} placeholder="0" keyboardType="numeric" />
                  </View>
                </View>
                <Field label={t('notesLabel')} value={notes} onChangeText={setNotes} placeholder={t('notesPh')} multiline />
              </ScrollView>
              <PrimaryButton title={t('reconCreateBtn')} onPress={() => void submit()} loading={actions.createSession.isPending} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },
  card: { padding: 14, gap: 8 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  cardSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 14, paddingVertical: 13, marginTop: 6,
  },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 28, maxHeight: '90%', gap: 12,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  modalTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  modalSub: { color: c.muted, fontSize: 12, marginTop: 2 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  chip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white, maxWidth: '100%',
  },
  chipActive: { borderColor: c.green, backgroundColor: c.mint },
  chipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: c.green },
  chipEmpty: { color: c.muted, fontSize: 12, fontStyle: 'italic' },
  row2: { flexDirection: 'row', gap: 10 },
}));
