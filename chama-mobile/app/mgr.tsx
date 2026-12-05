import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useConfirmMgrPosition, useDisburseMgrPayout, useMarkMgrReceived, useMgrMembers, useMgrOverview, useProposeMgrPayout, useRecordMgrPayment, useReorderMgrRotation, useSendMgrReminders } from '../src/features/mgr/hooks';
import { MgrRound } from '../src/features/mgr/api';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { I18nKey } from '../src/constants/i18n';
import PaymentSheet, { type PaymentRequest } from '../src/features/payments/PaymentSheet';
import { appConfirm, toastApi } from '../src/components/DialogHost';
import { ThemeTokens } from '../src/theme/tokens';

const ROUND_STATUS_LABELS: Record<string, I18nKey> = {
  upcoming: 'stUpcoming',
  awaiting_confirmation: 'stAwaitingConfirmation',
  collecting: 'stCollecting',
  target_reached: 'stTargetReached',
  eligibility_checking: 'stEligibility',
  payout_proposed: 'stPayoutProposed',
  pending_approval: 'stPendingApproval',
  approved: 'statusApproved',
  disbursing: 'stDisbursing',
  awaiting_receipt: 'stAwaitingReceipt',
  on_hold: 'stOnHold',
  completed: 'stCompleted',
  paid: 'stPaid',
  cancelled: 'stCancelled',
};

const ACTIVE_ROUND_STATUSES = [
  'awaiting_confirmation', 'collecting', 'target_reached', 'eligibility_checking',
  'payout_proposed', 'pending_approval', 'approved', 'disbursing',
  'awaiting_receipt', 'on_hold', 'upcoming',
];
const DONE_ROUND_STATUSES = ['completed', 'paid', 'cancelled'];

const TABS = [
  { key: 'overview', labelKey: 'tabOverview', icon: 'grid-outline' },
  { key: 'rotation', labelKey: 'tabRotation', icon: 'sync-outline' },
  { key: 'history', labelKey: 'tabHistory', icon: 'time-outline' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

function roundStatusLabel(status: string): I18nKey {
  return ROUND_STATUS_LABELS[status] || 'statusPending';
}

function recipientId(round?: MgrRound | null): string {
  const recipient = round?.recipient_id;
  if (recipient && typeof recipient === 'object') return String(recipient._id || '');
  return String(recipient || '');
}

function daysUntil(value?: string): number | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86400000);
}

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function MgrScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { membershipId, isReadOnly, role, activeWorkspace, type } = useWorkspace();
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const overviewQuery = useMgrOverview();
  const confirmPosition = useConfirmMgrPosition();
  const markReceived = useMarkMgrReceived();
  const sendReminders = useSendMgrReminders();
  const proposePayout = useProposeMgrPayout();
  const disbursePayout = useDisburseMgrPayout();
  const recordPayment = useRecordMgrPayment();
  const reorderRotation = useReorderMgrRotation();
  const membersQuery = useMgrMembers();
  const overview = overviewQuery.data;
  const [tab, setTab] = useState<TabKey>('overview');
  const isTreasurer = role === 'treasurer';
  const [remindCtx, setRemindCtx] = useState<{ roundId: string; participantId?: string; label?: string } | null>(null);
  const [remindChannels, setRemindChannels] = useState<string[]>(['app']);

  const rounds = useMemo(() => {
    return [...(overview?.rounds || [])].sort((a, b) => (a.round_number || 0) - (b.round_number || 0));
  }, [overview?.rounds]);

  const currentRound = overview?.currentRound;
  const collected = Number(currentRound?.collected_amount || 0);
  const expected = Number(currentRound?.expected_amount || 0);
  const progress = expected > 0 ? Math.min(1, collected / expected) : 0;

  const myObligation = useMemo(() => {
    const list = overview?.obligations || [];
    return list.find((o) => {
      const participant = o.participant_id;
      const pid = typeof participant === 'object' ? participant?._id : participant;
      return String(pid) === String(membershipId);
    });
  }, [overview?.obligations, membershipId]);

  const myDue = myObligation
    ? Math.max(0, Number(myObligation.expected_amount || 0) - Number(myObligation.paid_amount || 0))
    : 0;

  const myNextPayoutRound = useMemo(() => {
    return rounds.find(
      (r) => recipientId(r) === String(membershipId) && !DONE_ROUND_STATUSES.includes(r.status)
    );
  }, [rounds, membershipId]);

  const rotationRounds = useMemo(() => {
    return rounds.filter((r) => ACTIVE_ROUND_STATUSES.includes(r.status) || DONE_ROUND_STATUSES.includes(r.status));
  }, [rounds]);

  const historyRounds = useMemo(() => {
    return rounds.filter((r) => DONE_ROUND_STATUSES.includes(r.status));
  }, [rounds]);

  // Treasurer reorder: swap two upcoming rounds' recipients, then persist the
  // full sequence via PATCH /policy/:id/reorder (backend rewrites upcoming
  // rounds' recipient_id by round_number index and audit-logs the change).
  const canReorder = isTreasurer && !isReadOnly && String(overview?.policy?.status) === 'active' && Boolean(overview?.policy?._id);

  const rotationOrderIds = useMemo(() => {
    const policyParts = (overview?.policy?.participants || []).map((p: any) => String(typeof p === 'object' ? p?._id || p?.id : p));
    const byRound = new Map<number, string>();
    for (const r of rounds) {
      const rid = recipientId(r);
      if (rid) byRound.set(Number(r.round_number) || 0, rid);
    }
    const maxRound = Math.max(rounds.length, policyParts.length, ...rounds.map((r) => Number(r.round_number) || 0));
    const out: string[] = [];
    for (let i = 1; i <= maxRound; i += 1) {
      out.push(byRound.get(i) || policyParts[i - 1] || '');
    }
    return out;
  }, [rounds, overview?.policy?.participants]);

  const moveRotation = (round: MgrRound, dir: -1 | 1) => {
    if (!canReorder || reorderRotation.isPending) return;
    const sorted = [...rounds].sort((a, b) => (a.round_number || 0) - (b.round_number || 0));
    const idx = sorted.findIndex((r) => r._id === round._id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const a = sorted[idx];
    const b = sorted[swapIdx];
    // Only reorder rounds that haven't started paying out yet.
    if (a.status !== 'upcoming' || b.status !== 'upcoming') return;
    const next = [...rotationOrderIds];
    const posA = (Number(a.round_number) || 1) - 1;
    const posB = (Number(b.round_number) || 1) - 1;
    if (posA >= next.length || posB >= next.length) return;
    [next[posA], next[posB]] = [next[posB], next[posA]];
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    reorderRotation.mutate([String(overview?.policy?._id), next]);
  };

  const upcomingRounds = useMemo(() => {
    return rounds
      .filter((r) => r._id !== currentRound?._id && ['upcoming', 'awaiting_confirmation', 'collecting'].includes(r.status))
      .slice(0, 4);
  }, [rounds, currentRound?._id]);

  const workspaceId = String(activeWorkspace?._id || activeWorkspace?.id || '');
  const isChamaBacked = ['chama', 'burial-chama'].includes(String(type || '').toLowerCase());

  const handlePay = () => {
    if (!workspaceId || !myObligation?._id) {
      router.push('/contribute' as any);
      return;
    }
    setPayRequest({
      product: 'mgr',
      title: t('svcMgr'),
      workspaceId,
      ownerType: isChamaBacked ? 'Chama' : 'ContributionGroup',
      amount: myDue > 0 ? myDue : undefined,
      obligationId: String(myObligation._id),
      accountReference: activeWorkspace?.name || t('svcMgr'),
      transactionDescription: `MGR contribution to ${activeWorkspace?.name || 'chama'}`,
    });
  };

  const recipientName = (round?: MgrRound | null): string => {
    const recipient = round?.recipient_id;
    if (recipient && typeof recipient === 'object') {
      return recipient.user_id?.name || t('memberFallback');
    }
    return t('memberFallback');
  };

  const memberName = (membershipIdValue?: any): string => {
    const member = (membersQuery.data || []).find((m) => String(m._id) === String(membershipIdValue));
    const user = member?.user_id;
    return typeof user === 'object' ? user?.name || t('memberFallback') : t('memberFallback');
  };

  const obligationParticipantId = (o: any): string => {
    const p = o?.participant_id;
    return String(typeof p === 'object' ? p?._id : p || '');
  };

  const obligationMemberName = (o: any): string => {
    const p = o?.participant_id;
    if (p && typeof p === 'object' && p.user_id?.name) return p.user_id.name;
    return memberName(obligationParticipantId(o));
  };

  const memberPhone = (membershipIdValue?: any): string => {
    const member = (membersQuery.data || []).find((m) => String(m._id) === String(membershipIdValue));
    const user = member?.user_id;
    return typeof user === 'object' ? String(user?.phone || '') : '';
  };

  const cycleDaysLeft = currentRound ? daysUntil(currentRound.round_end || currentRound.due_date) : null;

  const unpaidObligations = useMemo(() => {
    return (overview?.obligations || []).filter((o) => {
      const due = Math.max(0, Number(o.expected_amount || 0) - Number(o.paid_amount || 0));
      return due > 0 && String(o.status) !== 'paid';
    });
  }, [overview?.obligations]);

  const openRemind = (roundId: string, participantId?: string, label?: string) => {
    setRemindCtx({ roundId, participantId, label });
    setRemindChannels(['app']);
  };

  const sendReminder = () => {
    if (!remindCtx || remindChannels.length === 0) return;
    sendReminders.mutate(
      { roundId: remindCtx.roundId, channels: remindChannels, participantId: remindCtx.participantId },
      {
        onSuccess: (res: any) => {
          const d = res?.delivered || {};
          const total = (d.app || 0) + (d.sms || 0) + (d.whatsapp || 0);
          toastApi.success(t('mgrRemindersSent', { count: total }));
          setRemindCtx(null);
        },
        onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('mgrReminderFailed')),
      }
    );
  };

  const payForMember = (o: any) => {
    const pid = obligationParticipantId(o);
    const due = Math.max(0, Number(o.expected_amount || 0) - Number(o.paid_amount || 0));
    if (!workspaceId || due <= 0) return;
    setPayRequest({
      product: 'contribution',
      title: `${obligationMemberName(o)} · ${t('svcMgr')}`,
      workspaceId,
      ownerType: isChamaBacked ? 'Chama' : 'ContributionGroup',
      amount: due,
      maxAmount: due,
      obligationId: String(o._id),
      planId: o.plan_id ? String(typeof o.plan_id === 'object' ? o.plan_id._id || o.plan_id.id : o.plan_id) : undefined,
      membershipId: pid || undefined,
      defaultPhone: memberPhone(pid) || undefined,
      accountReference: activeWorkspace?.name || t('svcMgr'),
      transactionDescription: `MGR contribution collected for ${obligationMemberName(o)}`,
    });
  };

  const roundActions = currentRound && isTreasurer && !isReadOnly ? (
    <View style={styles.treasurerActions}>
      {['collecting', 'target_reached', 'awaiting_confirmation'].includes(currentRound.status) && (
        <Pressable
          style={styles.actionChip}
          disabled={sendReminders.isPending}
          onPress={() => { try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {} openRemind(currentRound._id); }}
        >
          <Ionicons name="notifications-outline" size={15} color={colors.green} />
          <Text style={styles.actionChipText}>{t('sendReminders')}</Text>
        </Pressable>
      )}
      {currentRound.status === 'collecting' && expected > 0 && collected >= expected && (
        <Pressable
          style={styles.actionChip}
          disabled={proposePayout.isPending}
          onPress={async () => {
            const ok = await appConfirm(t('mgrConfirmProposeTitle'), t('mgrConfirmProposeMsg', { amount: formatKes(expected), name: recipientName(currentRound) }), { confirmText: t('proposePayout') });
            if (!ok) return;
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
            proposePayout.mutate(currentRound._id, {
              onSuccess: () => toastApi.success(t('mgrProposeSent')),
              onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('mgrActionFailed')),
            });
          }}
        >
          <Ionicons name="ribbon-outline" size={15} color={colors.green} />
          <Text style={styles.actionChipText}>{proposePayout.isPending ? t('submitting') : t('proposePayout')}</Text>
        </Pressable>
      )}
      {currentRound.status === 'approved' && (
        <Pressable
          style={[styles.actionChip, styles.actionChipSolid]}
          disabled={disbursePayout.isPending}
          onPress={async () => {
            const ok = await appConfirm(t('mgrConfirmDisburseTitle'), t('mgrConfirmDisburseMsg', { amount: formatKes(expected), name: recipientName(currentRound) }), { confirmText: t('disbursePayout'), danger: true });
            if (!ok) return;
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
            disbursePayout.mutate(currentRound._id, {
              onSuccess: () => toastApi.success(t('mgrDisbursed')),
              onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('mgrActionFailed')),
            });
          }}
        >
          <Ionicons name="send-outline" size={15} color="#fff" />
          <Text style={[styles.actionChipText, { color: '#fff' }]}>{disbursePayout.isPending ? t('disbursing') : t('disbursePayout')}</Text>
        </Pressable>
      )}
    </View>
  ) : null;

  const renderRoundRow = (round: MgrRound, showStatus = true, reorder?: { canUp: boolean; canDown: boolean; onMove: (dir: -1 | 1) => void }) => {
    const isCurrent = round._id === currentRound?._id;
    const isMine = recipientId(round) === String(membershipId);
    const statusLabel = t(roundStatusLabel(round.status));
    return (
      <View key={round._id} style={styles.roundRowWrap}>
        <View style={styles.roundRow}>
          {reorder && (
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Pressable onPress={() => reorder.onMove(-1)} disabled={!reorder.canUp} hitSlop={6}>
                <Ionicons name="chevron-up" size={16} color={reorder.canUp ? colors.green : '#cbd5d1'} />
              </Pressable>
              <Pressable onPress={() => reorder.onMove(1)} disabled={!reorder.canDown} hitSlop={6}>
                <Ionicons name="chevron-down" size={16} color={reorder.canDown ? colors.green : '#cbd5d1'} />
              </Pressable>
            </View>
          )}
          <View style={[styles.roundRowIcon, isCurrent && styles.roundRowIconActive]}>
            <Ionicons name="sync-outline" size={16} color={isCurrent ? '#fff' : colors.green} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.roundRowTitle}>
              {t('roundLabel', { n: round.round_number })}
              {isMine ? ` · ${t('yourTurn')}` : ''}
            </Text>
            <Text style={styles.roundRowSub} numberOfLines={1}>
              {recipientName(round)} · {t('dueLabel', { date: formatDate(round.due_date) })}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text style={styles.roundRowAmount}>{formatKes(round.expected_amount)}</Text>
            {showStatus ? (
              <Text style={[styles.roundRowStatus, isCurrent && { color: colors.green }]}>
                {isCurrent ? t('current') : statusLabel}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  const renderOverview = () => (
    <View style={styles.tabContent}>
      {currentRound ? (
        <Card style={styles.roundCard}>
          <View style={styles.roundTopRow}>
            <Text style={styles.roundTitle}>{t('roundLabel', { n: currentRound.round_number })}</Text>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>
                {t(roundStatusLabel(currentRound.status))}
              </Text>
            </View>
          </View>

          <View style={styles.recipientRow}>
            <Ionicons name="person-circle-outline" size={20} color={colors.green} />
            <Text style={styles.recipientText}>
              {t('payoutTo', { name: recipientName(currentRound) })}
            </Text>
          </View>

          <View style={styles.progressMeta}>
            <Text style={styles.progressLabel}>
              {t('collectedOf', { collected: formatKes(collected), expected: formatKes(expected) })}
            </Text>
            <Text style={styles.progressLabel}>{t('dueDate', { date: formatDate(currentRound.due_date) })}</Text>
            {cycleDaysLeft !== null && ['collecting', 'target_reached', 'awaiting_confirmation'].includes(currentRound.status) && (
              <Text style={[styles.progressLabel, cycleDaysLeft <= 2 && { color: colors.red, fontWeight: '700' }]}>
                {cycleDaysLeft <= 0 ? t('mgrCycleEndsToday') : t('mgrDaysLeft', { count: cycleDaysLeft })}
              </Text>
            )}
          </View>
          {isTreasurer && !isReadOnly && unpaidObligations.length > 0 && (
            <Text style={styles.unpaidNote}>
              {t('mgrUnpaidCount', { count: unpaidObligations.length, total: (overview?.obligations || []).length })}
            </Text>
          )}
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>

          {roundActions}

          {/* Treasurer confirms the rotation position for this round */}
          {currentRound.status === 'awaiting_confirmation' && role === 'treasurer' && !isReadOnly && (
            <PrimaryButton
              title={confirmPosition.isPending ? t('confirming') : t('confirmPosition')}
              onPress={() => {
                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
                confirmPosition.mutate(currentRound._id);
              }}
            />
          )}
        </Card>
      ) : (
        <Card>
          <Text style={styles.muted}>{t('noActiveRound')}</Text>
        </Card>
      )}

      {myNextPayoutRound && (
        <Card style={styles.myCard}>
          <Ionicons name="gift-outline" size={20} color={colors.green} />
          <View style={{ flex: 1 }}>
            <Text style={styles.myLabel}>{t('yourNextPayout')}</Text>
            <Text style={styles.mySub}>
              {t('roundLabel', { n: myNextPayoutRound.round_number })} · {t('dueLabel', { date: formatDate(myNextPayoutRound.due_date) })}
            </Text>
          </View>
          {myNextPayoutRound.status === 'awaiting_receipt' && !isReadOnly && (
            <PrimaryButton
              title={markReceived.isPending ? t('saving') : t('markReceived')}
              onPress={() => {
                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
                markReceived.mutate(myNextPayoutRound._id);
              }}
            />
          )}
        </Card>
      )}

      {/* Treasurer: per-member collection status + offline payment recording */}
      {isTreasurer && !isReadOnly && (overview?.obligations || []).length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('collectionStatus')}</Text>
          <View style={styles.listCard}>
            {(overview?.obligations || []).map((o, idx, arr) => {
              const pid = obligationParticipantId(o);
              const expectedAmt = Number(o.expected_amount || 0);
              const paidAmt = Number(o.paid_amount || 0);
              const due = Math.max(0, expectedAmt - paidAmt);
              const paid = due <= 0 || String(o.status) === 'paid';
              return (
                <View key={o._id}>
                  <View style={styles.roundRow}>
                    <View style={[styles.roundRowIcon, paid && { backgroundColor: colors.green }]}>
                      <Ionicons name={paid ? 'checkmark' : 'time-outline'} size={15} color={paid ? '#fff' : colors.green} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.roundRowTitle}>{obligationMemberName(o)}</Text>
                      <Text style={styles.roundRowSub}>
                        {formatKes(paidAmt)} / {formatKes(expectedAmt)}
                        {o.due_date ? ` · ${t('dueLabel', { date: formatDate(o.due_date) })}` : ''}
                      </Text>
                    </View>
                    {!paid && due > 0 && (
                      <View style={styles.memberActions}>
                        <Pressable
                          style={styles.memberActionBtn}
                          disabled={sendReminders.isPending}
                          onPress={() => {
                            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                            openRemind(currentRound?._id || '', pid, obligationMemberName(o));
                          }}
                          hitSlop={6}
                        >
                          <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.green} />
                        </Pressable>
                        <Pressable
                          style={styles.memberActionBtn}
                          onPress={() => { try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {} payForMember(o); }}
                          hitSlop={6}
                        >
                          <Ionicons name="phone-portrait-outline" size={15} color={colors.orange} />
                        </Pressable>
                        <Pressable
                          style={styles.recordBtn}
                          disabled={recordPayment.isPending}
                          onPress={() => {
                            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                            recordPayment.mutate({ memberId: pid, amount: due, paymentMethod: 'cash' }, {
                              onSuccess: () => toastApi.success(t('mgrCashRecorded')),
                              onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('mgrActionFailed')),
                            });
                          }}
                        >
                          <Text style={styles.recordBtnText}>{recordPayment.isPending ? '…' : t('recordCash')}</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                  {idx < arr.length - 1 && <View style={styles.divider} />}
                </View>
              );
            })}
          </View>
        </View>
      )}

      {myObligation && myDue > 0 && !isReadOnly && (
        <Card style={styles.myCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.myLabel}>{t('yourShare')}</Text>
            <Text style={styles.myAmount}>{formatKes(myDue)}</Text>
            {myObligation.due_date ? (
              <Text style={styles.mySub}>{t('dueDate', { date: formatDate(myObligation.due_date) })}</Text>
            ) : null}
          </View>
          <PrimaryButton title={t('payNow')} onPress={handlePay} />
        </Card>
      )}

      {upcomingRounds.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('upNext')}</Text>
          <View style={styles.listCard}>
            {upcomingRounds.map((round, idx) => (
              <View key={round._id}>
                {renderRoundRow(round, false)}
                {idx < upcomingRounds.length - 1 && <View style={styles.divider} />}
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );

  const renderRotation = () => (
    <View style={styles.tabContent}>
      <Card>
        <Text style={styles.sectionTitle}>{t('rotationOrder')}</Text>
        <Text style={styles.muted}>
          {t('roundsParticipants', { rounds: rounds.length, participants: overview?.policy?.participants?.length ?? '—' })}
        </Text>
      </Card>
      {rotationRounds.length === 0 ? (
        <EmptyState icon="sync-outline" title={t('noRounds')} description={t('noRoundsDesc')} />
      ) : (
        <View style={styles.listCard}>
          {rotationRounds.map((round, idx) => {
            const reorderable = canReorder && round.status === 'upcoming';
            return (
              <View key={round._id}>
                {renderRoundRow(round, true, reorderable ? {
                  canUp: idx > 0 && rotationRounds[idx - 1]?.status === 'upcoming',
                  canDown: idx < rotationRounds.length - 1 && rotationRounds[idx + 1]?.status === 'upcoming',
                  onMove: (dir) => moveRotation(round, dir),
                } : undefined)}
                {idx < rotationRounds.length - 1 && <View style={styles.divider} />}
              </View>
            );
          })}
        </View>
      )}

      {/* Member directory with payout order */}
      {(membersQuery.data || []).length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('membersPayoutOrder')}</Text>
          <View style={styles.listCard}>
            {(membersQuery.data || []).map((member, idx, arr) => {
              const payoutRound = rounds.find((r) => recipientId(r) === String(member._id) && !DONE_ROUND_STATUSES.includes(r.status));
              const user = member.user_id;
              const name = typeof user === 'object' ? user?.name || t('memberFallback') : t('memberFallback');
              return (
                <View key={member._id}>
                  <View style={styles.roundRow}>
                    <View style={styles.roundRowIcon}>
                      <Text style={{ color: colors.green, fontSize: 12, fontWeight: '900' }}>{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.roundRowTitle}>{name}</Text>
                      <Text style={styles.roundRowSub}>
                        {payoutRound ? `${t('roundLabel', { n: payoutRound.round_number })} · ${formatDate(payoutRound.due_date)}` : t('noUpcomingPayout')}
                      </Text>
                    </View>
                  </View>
                  {idx < arr.length - 1 && <View style={styles.divider} />}
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );

  const renderHistory = () => (
    <View style={styles.tabContent}>
      {historyRounds.length === 0 ? (
        <EmptyState icon="time-outline" title={t('noCompleted')} description={t('noCompletedDesc')} />
      ) : (
        <View style={styles.listCard}>
          {historyRounds.map((round, idx) => (
            <View key={round._id}>
              {renderRoundRow(round)}
              {idx < historyRounds.length - 1 && <View style={styles.divider} />}
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const renderTab = () => {
    switch (tab) {
      case 'overview': return renderOverview();
      case 'rotation': return renderRotation();
      case 'history': return renderHistory();
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title={t('svcMgr')}
        subtitle={overview?.policy?.name || t('mgrSub')}
        assistant
      />

      {overviewQuery.isLoading ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Card><LoadingSkeleton width="100%" height={150} /></Card>
          <Card><LoadingSkeleton width="100%" height={120} /></Card>
        </ScrollView>
      ) : overviewQuery.isError ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorText}>{t('mgrLoadError')}</Text>
          </Card>
        </ScrollView>
      ) : !overview?.hasPolicy || !overview?.policy ? (
        <ScrollView contentContainerStyle={styles.content}>
          <EmptyState
            icon="sync-outline"
            title={t('noMgr')}
            description={t('noMgrDesc')}
          />
          {role === 'treasurer' && !isReadOnly && (
            <PrimaryButton title={t('mgrSetupCta')} onPress={() => router.push('/mgr-setup' as any)} />
          )}
        </ScrollView>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={overviewQuery.isRefetching}
                onRefresh={() => { overviewQuery.refetch(); }}
                tintColor={colors.green}
              />
            }
          >
            {renderTab()}

            {String(overview?.policy?.status) === 'draft' && role === 'treasurer' && !isReadOnly && (
              <PrimaryButton title={t('mgrEditActivateCta')} onPress={() => router.push('/mgr-setup' as any)} />
            )}
          </ScrollView>

          <View style={[styles.tabBar, { paddingBottom: 12 + insets.bottom }]}>
            {TABS.map((tabDef) => {
              const active = tab === tabDef.key;
              return (
                <Pressable
                  key={tabDef.key}
                  style={styles.tabBtn}
                  onPress={() => {
                    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                    setTab(tabDef.key);
                  }}
                >
                  <Ionicons name={tabDef.icon as any} size={20} color={active ? colors.green : colors.muted} />
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t(tabDef.labelKey)}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => { setPayRequest(null); overviewQuery.refetch(); }}
      />

      {/* Reminder channel picker — app, SMS and WhatsApp delivery */}
      <Modal visible={!!remindCtx} transparent animationType="fade" onRequestClose={() => setRemindCtx(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setRemindCtx(null)}>
          <Pressable style={styles.remindCard} onPress={() => {}}>
            <Text style={styles.remindTitle}>{t('mgrReminderTitle')}</Text>
            <Text style={styles.remindSub}>
              {remindCtx?.label ? t('mgrReminderFor', { name: remindCtx.label }) : t('mgrReminderAll')}
            </Text>
            {([
              { key: 'app', label: t('mgrChannelApp'), icon: 'notifications-outline' as const, hint: t('mgrChannelAppHint') },
              { key: 'sms', label: t('mgrChannelSms'), icon: 'chatbox-outline' as const, hint: t('mgrChannelSmsHint') },
              { key: 'whatsapp', label: t('mgrChannelWhatsApp'), icon: 'logo-whatsapp' as const, hint: t('mgrChannelWhatsAppHint') },
            ]).map((ch) => {
              const on = remindChannels.includes(ch.key);
              return (
                <Pressable key={ch.key} style={styles.channelRow} onPress={() => {
                  try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                  setRemindChannels((prev) => on ? prev.filter((c) => c !== ch.key) : [...prev, ch.key]);
                }}>
                  <View style={[styles.channelIcon, on && { backgroundColor: colors.green }]}>
                    <Ionicons name={ch.icon} size={16} color={on ? '#fff' : colors.green} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.channelLabel}>{ch.label}</Text>
                    <Text style={styles.channelHint}>{ch.hint}</Text>
                  </View>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.green : colors.muted} />
                </Pressable>
              );
            })}
            <Pressable
              style={[styles.remindSendBtn, (sendReminders.isPending || remindChannels.length === 0) && { opacity: 0.5 }]}
              disabled={sendReminders.isPending || remindChannels.length === 0}
              onPress={sendReminder}
            >
              <Ionicons name="send-outline" size={15} color="#fff" />
              <Text style={styles.remindSendText}>
                {sendReminders.isPending ? t('sendingEllipsis') : t('mgrSendReminders')}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 24 },
  tabContent: { gap: 14 },
  errorCard: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  errorText: { color: c.red, fontSize: 14, textAlign: 'center' },
  roundCard: { gap: 12 },
  roundTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roundTitle: { fontSize: 18, fontWeight: '900', color: c.ink },
  statusPill: {
    backgroundColor: '#DDF1E1',
    borderRadius: 100,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  statusPillText: { color: c.green, fontSize: 11, fontWeight: '800' },
  recipientRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recipientText: { color: '#4F6455', fontSize: 13 },
  recipientName: { color: c.ink, fontWeight: '800' },
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  progressLabel: { color: '#4F6455', fontSize: 12, fontWeight: '700' },
  progressTrack: {
    height: 8,
    borderRadius: 100,
    backgroundColor: c.paper,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 100,
    backgroundColor: c.green,
  },
  myCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0A3F22',
    borderRadius: 20,
    padding: 18,
    shadowColor: '#0A3F22',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  myLabel: {
    color: '#B7DCC0',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  myAmount: { color: '#fff', fontSize: 26, fontWeight: '900', marginTop: 4, fontVariant: ['tabular-nums'] },
  mySub: { color: '#DDF1E1', fontSize: 12, marginTop: 4 },
  muted: { color: '#4F6455', fontSize: 14 },
  section: { gap: 8 },
  sectionTitle: {
    color: '#4F6455',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    paddingLeft: 4,
    textTransform: 'uppercase',
  },
  listCard: {
    backgroundColor: c.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E8F0EA',
    overflow: 'hidden',
  },
  roundRowWrap: {},
  roundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 60,
  },
  roundRowIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#DDF1E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundRowIconActive: { backgroundColor: c.green },
  roundRowTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  roundRowSub: { color: '#4F6455', fontSize: 12, marginTop: 1 },
  roundRowAmount: { color: c.ink, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  roundRowStatus: { color: c.muted, fontSize: 10, fontWeight: '800' },
  divider: { height: 1, backgroundColor: '#E8F0EA', marginLeft: 60 },
  treasurerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#0F7A2A',
    borderRadius: 100,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  actionChipSolid: { backgroundColor: '#0F7A2A', borderColor: '#0F7A2A' },
  actionChipText: { color: '#0F6B26', fontSize: 12, fontWeight: '800' },
  recordBtn: {
    borderWidth: 1,
    borderColor: c.green,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  recordBtnText: { color: c.green, fontSize: 11, fontWeight: '800' },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E8F0EA',
    backgroundColor: c.white,
    paddingTop: 8,
    paddingBottom: 12,
  },
  tabBtn: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6 },
  tabLabel: { fontSize: 10, fontWeight: '700', color: '#4F6455' },
  tabLabelActive: { color: c.green },
  unpaidNote: { color: '#9A4A0B', fontSize: 12, fontWeight: '700', marginTop: -4 },
  memberActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  memberActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DDF1E1',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,63,34,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  remindCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: c.white,
    borderRadius: 20,
    padding: 20,
    gap: 8,
  },
  remindTitle: { fontSize: 16, fontWeight: '900', color: c.ink },
  remindSub: { fontSize: 13, color: c.muted, marginBottom: 6 },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E8F0EA',
  },
  channelIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#DDF1E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelLabel: { fontSize: 14, fontWeight: '800', color: c.ink },
  channelHint: { fontSize: 11, color: '#4F6455' },
  remindSendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: c.green,
    borderRadius: 14,
    paddingVertical: 13,
    marginTop: 10,
  },
  remindSendText: { color: '#fff', fontSize: 14, fontWeight: '800' },
}));
