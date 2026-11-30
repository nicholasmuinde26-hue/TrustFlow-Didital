import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '@/src/settings/haptics';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { I18nKey } from '../src/constants/i18n';
import PaymentSheet, { type PaymentRequest } from '../src/features/payments/PaymentSheet';
import {
  useChamaContributions,
  useChamaContribution,
  useCreateContribution,
  useApproveContribution,
  useRejectContribution,
  useCloseContribution,
  useProposePayout,
  useDisburseContribution,
  useSignPayoutApproval,
  useCancelContribution,
} from '../src/features/chamaContributions/hooks';
import type { ChamaContribution } from '../src/features/chamaContributions/api';
import { ThemeTokens } from '../src/theme/tokens';

// Backend restricts these actions to chairperson/treasurer/secretary.
const CC_OFFICIAL_ROLES = ['chairperson', 'treasurer', 'secretary'];

const PURPOSES: { key: string; icon: keyof typeof Ionicons.glyphMap; color: string }[] = [
  { key: 'emergency', icon: 'alert-circle-outline', color: '#e11d48' },
  { key: 'wedding', icon: 'heart-outline', color: '#c026d3' },
  { key: 'medical', icon: 'medkit-outline', color: '#0284c7' },
  { key: 'funeral', icon: 'flower-outline', color: '#475569' },
  { key: 'purchase', icon: 'bag-handle-outline', color: '#d97706' },
  { key: 'other', icon: 'cash-outline', color: colors.green },
];

const STATUS_META: Record<string, { key: I18nKey; color: string; bg: string }> = {
  pending_approval: { key: 'ccStatusPending', color: '#b45309', bg: '#fef3c7' },
  active: { key: 'ccStatusActive', color: '#047857', bg: '#d1fae5' },
  closed: { key: 'ccStatusClosed', color: '#475569', bg: '#e2e8f0' },
  payout_pending: { key: 'ccStatusPayoutPending', color: '#6d28d9', bg: '#ede9fe' },
  completed: { key: 'ccStatusCompleted', color: '#047857', bg: '#d1fae5' },
  rejected: { key: 'ccStatusRejected', color: '#be123c', bg: '#ffe4e6' },
  cancelled: { key: 'ccStatusCancelled', color: '#64748b', bg: '#e2e8f0' },
};

type FilterKey = 'all' | 'active' | 'pending' | 'payouts' | 'past';

const FILTERS: { key: FilterKey; labelKey: I18nKey }[] = [
  { key: 'all', labelKey: 'ccFilterAll' },
  { key: 'active', labelKey: 'ccFilterActive' },
  { key: 'pending', labelKey: 'ccFilterPending' },
  { key: 'payouts', labelKey: 'ccFilterPayouts' },
  { key: 'past', labelKey: 'ccFilterPast' },
];

function toNumber(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  const raw = typeof v === 'object' ? (v as any).$numberDecimal ?? String(v) : v;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function collectedOf(c: ChamaContribution): number {
  return c.balance !== undefined && c.balance !== null ? toNumber(c.balance) : toNumber(c.collected_amount);
}

function targetOf(c: ChamaContribution): number | null {
  const t = toNumber(c.target_amount);
  return t > 0 ? t : null;
}

function pctOf(c: ChamaContribution): number | null {
  const t = targetOf(c);
  if (!t) return null;
  return Math.min(100, Math.round((collectedOf(c) / t) * 100));
}

function daysLeft(c: ChamaContribution): number | null {
  if (!c.deadline || c.status !== 'active') return null;
  const ms = new Date(c.deadline).setHours(23, 59, 59, 999) - Date.now();
  return Math.ceil(ms / 86_400_000);
}

function formatDate(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

function memberName(c: ChamaContribution): string | null {
  const u = c.beneficiary_membership_id?.user_id;
  return u?.name || u?.full_name || null;
}

function purposeMeta(key?: string) {
  return PURPOSES.find((p) => p.key === key) || PURPOSES[PURPOSES.length - 1];
}

export default function ChamaContributionsScreen() {
  const { t } = useI18n();
  const { activeWorkspace, role, type, membershipId } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const isChama = type === 'chama';
  const isOfficial = CC_OFFICIAL_ROLES.includes(role || '');

  const listQuery = useChamaContributions(isChama);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const [toast, setToast] = useState('');

  const contributions = useMemo(() => {
    const list = Array.isArray(listQuery.data) ? listQuery.data : [];
    switch (filter) {
      case 'active': return list.filter((c) => c.status === 'active');
      case 'pending': return list.filter((c) => c.status === 'pending_approval');
      case 'payouts': return list.filter((c) => ['closed', 'payout_pending'].includes(c.status));
      case 'past': return list.filter((c) => ['completed', 'rejected', 'cancelled'].includes(c.status));
      default: return list;
    }
  }, [listQuery.data, filter]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const onCreated = () => {
    setShowCreate(false);
    listQuery.refetch();
  };

  return (
    <Screen>
      <ScreenHeader
        title={t('ccTitle')}
        subtitle={t('ccSub')}
        rightAction={{ icon: 'add', onPress: () => setShowCreate(true) }}
      />

      {/* Filter chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <Pressable
              key={f.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                setFilter(f.key);
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(f.labelKey)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={listQuery.isRefetching}
            onRefresh={() => { void listQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {listQuery.isLoading ? (
          <>
            <Card><LoadingSkeleton width="100%" height={110} /></Card>
            <Card><LoadingSkeleton width="100%" height={110} /></Card>
          </>
        ) : contributions.length === 0 ? (
          <EmptyState icon="heart-outline" title={t('ccEmpty')} description={t('ccEmptyDesc')} />
        ) : (
          contributions.map((c) => (
            <ContributionCard
              key={c._id}
              contribution={c}
              onPress={() => setSelectedId(String(c._id))}
            />
          ))
        )}
      </ScrollView>

      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      <ContributionDetailSheet
        contributionId={selectedId}
        workspaceId={workspaceId}
        isOfficial={isOfficial}
        membershipId={membershipId}
        onClose={() => setSelectedId(null)}
        onChipIn={(c) => {
          setSelectedId(null);
          setPayRequest({
            product: 'chamaContribution',
            title: c.title,
            workspaceId,
            chamaContributionId: c._id,
            receiptTitle: t('ccTitle'),
          });
        }}
        notify={notify}
      />

      <CreateContributionSheet
        visible={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={onCreated}
      />

      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => { setPayRequest(null); listQuery.refetch(); }}
      />
    </Screen>
  );
}

// ── List card ────────────────────────────────────────────────────────────────

function ContributionCard({ contribution: c, onPress }: { contribution: ChamaContribution; onPress: () => void }) {
  const { t } = useI18n();
  const purpose = purposeMeta(c.purpose);
  const status = STATUS_META[c.status] || STATUS_META.cancelled;
  const collected = collectedOf(c);
  const target = targetOf(c);
  const pct = pctOf(c);
  const dl = daysLeft(c);
  const beneficiary = memberName(c);

  return (
    <Pressable onPress={onPress}>
      <Card style={styles.card}>
        <View style={styles.cardTop}>
          <View style={[styles.purposeBadge, { backgroundColor: `${purpose.color}18` }]}>
            <Ionicons name={purpose.icon} size={18} color={purpose.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle} numberOfLines={1}>{c.title}</Text>
            <Text style={styles.cardSub}>
              {t(`ccPurpose${purpose.key === 'other' ? 'Other' : purpose.key[0].toUpperCase() + purpose.key.slice(1)}` as I18nKey)}
              {beneficiary ? ` · ${t('ccBeneficiary')} ${beneficiary}` : ''}
            </Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: status.bg }]}>
            <Text style={[styles.statusPillText, { color: status.color }]}>{t(status.key)}</Text>
          </View>
        </View>

        <View style={styles.progressWrap}>
          <View style={styles.progressMeta}>
            <Text style={styles.progressAmount}>{formatKes(collected)}</Text>
            <Text style={styles.progressTarget}>
              {target ? `${pct}% ${t('ccOfTarget', { target: formatKes(target) })}` : t('ccNoTarget')}
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct ?? (collected > 0 ? 4 : 0)}%` }]} />
          </View>
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.cardMeta}>
            {t('ccContributors', { count: c.contributors_count ?? 0 })}
            {(c.my_contributed ?? 0) > 0 ? ` · ${t('ccYouGave', { amount: formatKes(c.my_contributed) })}` : ''}
          </Text>
          {dl !== null && (
            <Text style={[styles.cardMeta, dl <= 7 && { color: '#d97706', fontWeight: '800' }]}>
              {dl < 0
                ? t('ccDeadlinePassed')
                : dl === 0
                  ? t('ccClosesToday')
                  : t('ccDaysLeft', { count: dl })}
            </Text>
          )}
        </View>
      </Card>
    </Pressable>
  );
}

// ── Detail sheet ─────────────────────────────────────────────────────────────

function ContributionDetailSheet({
  contributionId,
  workspaceId,
  isOfficial,
  membershipId,
  onClose,
  onChipIn,
  notify,
}: {
  contributionId: string | null;
  workspaceId?: string;
  isOfficial: boolean;
  membershipId?: string;
  onClose: () => void;
  onChipIn: (c: ChamaContribution) => void;
  notify: (msg: string) => void;
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const detailQuery = useChamaContribution(contributionId || undefined);
  const approve = useApproveContribution();
  const reject = useRejectContribution();
  const closeCollection = useCloseContribution();
  const proposePayout = useProposePayout();
  const disburse = useDisburseContribution();
  const signOff = useSignPayoutApproval();
  const cancelContribution = useCancelContribution();
  const [busy, setBusy] = useState(false);
  const [payoutPhone, setPayoutPhone] = useState('');

  const c = detailQuery.data;
  if (!contributionId) return null;

  const run = async (fn: () => Promise<unknown>, doneMsg: string) => {
    setBusy(true);
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      notify(doneMsg);
      detailQuery.refetch();
      onClose();
    } catch (err: any) {
      notify(err?.response?.data?.message || t('ccActionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const approval = c?.payout_approval;
  const iSigned = approval?.signed_by?.includes(String(membershipId));
  const iStartedIt = approval?.initiated_by && approval.initiated_by === String(membershipId);
  const payoutFullyApproved = approval?.status === 'approved';

  const canSignOff =
    isOfficial && c?.status === 'payout_pending' && approval?.status === 'pending' && !iSigned && !iStartedIt;
  const canDisburse = isOfficial && c?.status === 'payout_pending' && payoutFullyApproved;
  const payments = Array.isArray(c?.payments) ? c!.payments.slice(0, 8) : [];

  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay} />
      </TouchableWithoutFeedback>
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: 40 + insets.bottom }]} showsVerticalScrollIndicator={false}>
          {detailQuery.isLoading || !c ? (
            <LoadingSkeleton width="100%" height={160} />
          ) : (
            <>
              <View style={styles.detailTop}>
                <View style={[styles.purposeBadge, { backgroundColor: `${purposeMeta(c.purpose).color}18` }]}>
                  <Ionicons name={purposeMeta(c.purpose).icon} size={22} color={purposeMeta(c.purpose).color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.detailTitle}>{c.title}</Text>
                  <Text style={styles.detailSub}>
                    {t(`ccPurpose${purposeMeta(c.purpose).key === 'other' ? 'Other' : purposeMeta(c.purpose).key[0].toUpperCase() + purposeMeta(c.purpose).key.slice(1)}` as I18nKey)}
                    {' · '}
                    {t(STATUS_META[c.status]?.key || 'ccStatusCancelled')}
                  </Text>
                </View>
              </View>

              {c.description ? <Text style={styles.detailDesc}>{c.description}</Text> : null}

              {/* Progress */}
              <View style={styles.statGrid}>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{formatKes(collectedOf(c))}</Text>
                  <Text style={styles.statLabel}>{t('ccRaised')}</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{targetOf(c) ? formatKes(targetOf(c)) : '—'}</Text>
                  <Text style={styles.statLabel}>{t('ccStatTarget')}</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{c.contributors_count ?? 0}</Text>
                  <Text style={styles.statLabel}>{t('ccStatContributors')}</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{c.my_contributed ? formatKes(c.my_contributed) : '—'}</Text>
                  <Text style={styles.statLabel}>{t('ccStatMine')}</Text>
                </View>
              </View>

              {memberName(c) ? (
                <Text style={styles.detailMeta}>{t('ccBeneficiary')} {memberName(c)}</Text>
              ) : null}
              {c.createdAt ? (
                <Text style={styles.detailMeta}>{t('ccCreatedBy')} · {formatDate(c.createdAt)}</Text>
              ) : null}

              {/* Payout approval progress */}
              {c.status === 'payout_pending' && approval && (
                <Card style={styles.approvalCard}>
                  <Text style={styles.approvalTitle}>
                    {payoutFullyApproved ? t('ccReadyToDisburse') : t('ccPayoutProgress', {
                      approved: approval.approved ?? 0,
                      required: approval.required ?? 0,
                    })}
                  </Text>
                </Card>
              )}

              {/* Recent payments */}
              <Text style={styles.sectionLabel}>{t('ccPayments')}</Text>
              {payments.length === 0 ? (
                <Text style={styles.detailMeta}>{t('ccNoPayments')}</Text>
              ) : (
                <View style={styles.payList}>
                  {payments.map((p: any, i: number) => (
                    <View key={p?._id || i} style={styles.payRow}>
                      <Text style={styles.payName} numberOfLines={1}>
                        {p?.participant_id?.user_id?.name || p?.member_name || p?.payer_name || '—'}
                      </Text>
                      <Text style={styles.payAmount}>{formatKes(toNumber(p?.amount))}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Actions */}
              <View style={styles.actions}>
                {c.status === 'active' && (
                  <PrimaryButton title={t('ccChipIn')} onPress={() => onChipIn(c)} />
                )}
                {isOfficial && c.status === 'pending_approval' && (
                  <>
                    <PrimaryButton
                      title={t('ccApprove')}
                      loading={approve.isPending}
                      onPress={() => run(() => approve.mutateAsync(c._id), t('ccActionDone'))}
                    />
                    <Pressable
                      style={styles.dangerBtn}
                      disabled={busy}
                      onPress={() => run(() => reject.mutateAsync({ id: c._id }), t('ccActionDone'))}
                    >
                      <Text style={styles.dangerText}>{t('ccReject')}</Text>
                    </Pressable>
                  </>
                )}
                {isOfficial && c.status === 'active' && (
                  <Pressable
                    style={styles.secondaryBtn}
                    disabled={busy}
                    onPress={() => run(() => closeCollection.mutateAsync(c._id), t('ccActionDone'))}
                  >
                    <Text style={styles.secondaryText}>{t('ccCloseCollection')}</Text>
                  </Pressable>
                )}
                {isOfficial && c.status === 'closed' && (
                  <>
                    <View style={styles.payoutRow}>
                      <TextInput
                        style={styles.payoutInput}
                        placeholder="07XX XXX XXX"
                        placeholderTextColor="#98a8a0"
                        keyboardType="phone-pad"
                        value={payoutPhone}
                        onChangeText={setPayoutPhone}
                      />
                      <Pressable
                        style={[styles.secondaryBtn, { flex: 1 }]}
                        disabled={busy || proposePayout.isPending}
                        onPress={() =>
                          run(
                            () => proposePayout.mutateAsync({
                              id: c._id,
                              disbursement_method: 'mpesa',
                              phone_number: payoutPhone || undefined,
                            }),
                            t('ccActionDone'),
                          )
                        }
                      >
                        {proposePayout.isPending ? (
                          <ActivityIndicator color={colors.ink} />
                        ) : (
                          <Text style={styles.secondaryText}>{t('ccProposePayout')}</Text>
                        )}
                      </Pressable>
                    </View>
                  </>
                )}
                {canSignOff && approval?._id && (
                  <PrimaryButton
                    title={t('ccSignOff')}
                    loading={signOff.isPending}
                    onPress={() => run(() => signOff.mutateAsync({ requestId: approval._id! }), t('ccActionDone'))}
                  />
                )}
                {canDisburse && (
                  <PrimaryButton
                    title={t('ccDisburse')}
                    loading={disburse.isPending}
                    onPress={() => run(() => disburse.mutateAsync(c._id), t('ccActionDone'))}
                  />
                )}
                {isOfficial && ['active', 'pending_approval', 'closed'].includes(c.status) && (
                  <Pressable
                    style={styles.dangerBtn}
                    disabled={busy}
                    onPress={() => run(() => cancelContribution.mutateAsync({ id: c._id }), t('ccActionDone'))}
                  >
                    <Text style={styles.dangerText}>{t('ccCancelContribution')}</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ── Create sheet ─────────────────────────────────────────────────────────────

function CreateContributionSheet({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const create = useCreateContribution();
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('other');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (title.trim().length < 2) {
      setError(t('ccFieldTitle'));
      return;
    }
    const payload: Record<string, unknown> = {
      title: title.trim(),
      purpose,
      description: description.trim() || undefined,
    };
    if (target.trim()) {
      const n = Number(target.replace(/[^\d.]/g, ''));
      if (!Number.isFinite(n) || n <= 0) {
        setError(t('errWholeAmount'));
        return;
      }
      payload.target_amount = n;
    }
    if (deadline.trim()) {
      const d = new Date(deadline.trim());
      if (!Number.isNaN(d.getTime())) payload.deadline = d.toISOString();
    }
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await create.mutateAsync(payload);
      setTitle(''); setTarget(''); setDeadline(''); setDescription(''); setPurpose('other');
      onCreated();
    } catch (err: any) {
      setError(err?.response?.data?.message || t('ccActionFailed'));
    }
  };

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay} />
      </TouchableWithoutFeedback>
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: 40 + insets.bottom }]} keyboardShouldPersistTaps="handled">
          <Text style={styles.detailTitle}>{t('ccCreateTitle')}</Text>

          <Text style={styles.fieldLabel}>{t('ccFieldTitle')}</Text>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder={t('ccFieldTitlePh')} placeholderTextColor="#98a8a0" />

          <Text style={styles.fieldLabel}>{t('ccFieldPurpose')}</Text>
          <View style={styles.purposeGrid}>
            {PURPOSES.map((p) => {
              const active = purpose === p.key;
              return (
                <Pressable
                  key={p.key}
                  style={[styles.purposeChip, active && { borderColor: p.color, backgroundColor: `${p.color}12` }]}
                  onPress={() => setPurpose(p.key)}
                >
                  <Ionicons name={p.icon} size={16} color={active ? p.color : colors.muted} />
                  <Text style={[styles.purposeChipText, active && { color: p.color }]}>
                    {t(`ccPurpose${p.key === 'other' ? 'Other' : p.key[0].toUpperCase() + p.key.slice(1)}` as I18nKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>{t('ccFieldTarget')}</Text>
          <TextInput style={styles.input} value={target} onChangeText={setTarget} keyboardType="number-pad" inputMode="numeric" placeholder="0" placeholderTextColor="#98a8a0" />

          <Text style={styles.fieldLabel}>{t('ccFieldDeadline')}</Text>
          <TextInput style={styles.input} value={deadline} onChangeText={setDeadline} placeholder="2026-12-31" placeholderTextColor="#98a8a0" autoCapitalize="none" />

          <Text style={styles.fieldLabel}>{t('ccFieldDesc')}</Text>
          <TextInput style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]} value={description} onChangeText={setDescription} multiline placeholderTextColor="#98a8a0" />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <PrimaryButton title={t('ccSubmit')} loading={create.isPending} onPress={() => { void submit(); }} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 12, paddingBottom: 30 },
  chips: { gap: 8, paddingBottom: 4 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 100,
    backgroundColor: c.white, borderWidth: 1, borderColor: c.line,
  },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 13, fontWeight: '700', color: c.muted },
  chipTextActive: { color: c.white },
  card: { gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  purposeBadge: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  cardSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  statusPill: { borderRadius: 100, paddingVertical: 4, paddingHorizontal: 10 },
  statusPillText: { fontSize: 11, fontWeight: '800' },
  progressWrap: { gap: 6 },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  progressAmount: { fontSize: 16, fontWeight: '900', color: c.ink },
  progressTarget: { fontSize: 12, fontWeight: '700', color: c.muted },
  progressTrack: { height: 8, borderRadius: 100, backgroundColor: c.paper, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 100, backgroundColor: c.green },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardMeta: { fontSize: 12, color: c.muted, fontWeight: '600' },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: c.white, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    maxHeight: '90%',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginTop: 12 },
  sheetBody: { padding: 20, gap: 14, paddingBottom: 40 },
  detailTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  detailTitle: { fontSize: 18, fontWeight: '900', color: c.ink, flex: 1 },
  detailSub: { fontSize: 12, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  detailDesc: { fontSize: 14, color: c.ink, lineHeight: 20 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    flexGrow: 1, flexBasis: '45%', backgroundColor: c.paper,
    borderRadius: 14, padding: 12, alignItems: 'center',
  },
  statValue: { fontSize: 17, fontWeight: '900', color: c.ink },
  statLabel: { fontSize: 11, fontWeight: '700', color: c.muted, marginTop: 2 },
  detailMeta: { fontSize: 12, color: c.muted },
  approvalCard: { padding: 14 },
  approvalTitle: { fontSize: 14, fontWeight: '800', color: '#6d28d9' },
  sectionLabel: { fontSize: 11, fontWeight: '800', color: c.muted, letterSpacing: 1, paddingLeft: 4 },
  payList: {
    backgroundColor: c.white, borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden',
  },
  payRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 11, paddingHorizontal: 14,
  },
  payName: { fontSize: 13, fontWeight: '700', color: c.ink, flex: 1, marginRight: 10 },
  payAmount: { fontSize: 13, fontWeight: '900', color: c.ink },
  actions: { gap: 10, marginTop: 6 },
  secondaryBtn: {
    minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16,
    backgroundColor: c.white,
  },
  secondaryText: { fontSize: 14, fontWeight: '800', color: c.ink },
  dangerBtn: {
    minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: `${c.red}12`, borderWidth: 1, borderColor: `${c.red}30`,
  },
  dangerText: { fontSize: 14, fontWeight: '800', color: c.red },
  payoutRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  payoutInput: {
    flex: 1, minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14,
    paddingHorizontal: 14, fontSize: 15, color: c.ink, backgroundColor: '#fff',
  },
  fieldLabel: { fontSize: 12, fontWeight: '800', color: c.muted, letterSpacing: 0.4 },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.ink, backgroundColor: '#fff',
  },
  purposeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  purposeChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: c.line, borderRadius: 100,
    paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.white,
  },
  purposeChipText: { fontSize: 12, fontWeight: '700', color: c.muted },
  errorText: { color: c.red, fontSize: 13 },
  toast: {
    position: 'absolute', bottom: 90, alignSelf: 'center',
    backgroundColor: c.ink, borderRadius: 100, paddingHorizontal: 18, paddingVertical: 10,
  },
  toastText: { color: c.white, fontSize: 13, fontWeight: '700' },
}));
