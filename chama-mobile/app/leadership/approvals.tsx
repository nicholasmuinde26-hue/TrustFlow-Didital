import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert } from '@/src/components/DialogHost';
import api, { unwrap } from '@/src/api/client';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { usePendingLoans, useLoanActions } from '@/src/features/loans/hooks';
import { membersApi } from '@/src/features/members/api';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, Pill, SectionLabel, money, fmtDate } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

// Unified approvals inbox — every queue that needs an officer's decision,
// in one scroll: sign-off requests, loan applications, join requests,
// savings withdrawals and member exits.
export default function LeadershipApprovalsScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();

  const loansQuery = usePendingLoans();
  const loanActions = useLoanActions();

  const signoffsQuery = useQuery({
    queryKey: ['leadership-signoffs', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      try {
        const res = unwrap<any>(await api.get(`/approvals/chama/${workspaceId}`, { params: { status: 'pending' } }));
        return Array.isArray(res) ? res : res?.requests || [];
      } catch { return []; }
    },
    staleTime: 60_000,
  });

  const joinsQuery = useQuery({
    queryKey: ['leadership-join-requests', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      try { return await membersApi.getJoinRequests(workspaceId!); } catch { return []; }
    },
    staleTime: 60_000,
  });

  const withdrawalsQuery = useQuery({
    queryKey: ['leadership-pending-withdrawals', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      try {
        const res = unwrap<any>(await api.get(`/chamas/${workspaceId}/withdrawals`, { params: { status: 'pending', limit: 50 } }));
        const list = res?.withdrawals || res?.data?.withdrawals || (Array.isArray(res) ? res : []);
        return Array.isArray(list) ? list : [];
      } catch { return []; }
    },
    staleTime: 60_000,
  });

  const exitsQuery = useQuery({
    queryKey: ['leadership-exit-requests', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      try { return await leadershipApi.listExitRequests(workspaceId!, 'open'); } catch { return { items: [] }; }
    },
    staleTime: 60_000,
  });

  const disputesQuery = useQuery({
    queryKey: ['leadership-open-disputes-count', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      try {
        const res = await leadershipApi.listObligationDisputes(workspaceId!, { status: 'open' });
        return res?.disputes?.length ?? 0;
      } catch { return 0; }
    },
    staleTime: 60_000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['leadership-signoffs', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-join-requests', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-pending-withdrawals', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-exit-requests', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['pending-loans', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-open-disputes-count', workspaceId] });
  };

  const signoffs: any[] = Array.isArray(signoffsQuery.data) ? signoffsQuery.data : [];
  const joins: any[] = Array.isArray(joinsQuery.data) ? joinsQuery.data : [];
  const withdrawals: any[] = Array.isArray(withdrawalsQuery.data) ? withdrawalsQuery.data : [];
  const exitsRaw = exitsQuery.data;
  const exits: any[] = Array.isArray(exitsRaw) ? exitsRaw : exitsRaw?.items || exitsRaw?.requests || exitsRaw?.exits || [];
  const loans = Array.isArray((loansQuery.data as any)?.loans) ? (loansQuery.data as any).loans : [];
  const openDisputes = disputesQuery.data ?? 0;

  const totalPending = signoffs.length + joins.length + withdrawals.length + exits.length + loans.length + openDisputes;

  const decideSignoff = (req: any, decision: 'approved' | 'rejected') => {
    appAlert(
      decision === 'approved' ? t('approveRequest') : t('rejectRequest'),
      req.title || req.description || '',
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: decision === 'approved' ? t('approve') : t('reject'),
          style: decision === 'rejected' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await leadershipApi.signoffApproval(req._id || req.id, { status: decision });
              refresh();
            } catch (e: any) {
              appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
            }
          },
        },
      ]
    );
  };

  const decideJoin = (m: any, approve: boolean) => {
    const id = m._id || m.id || m.membership_id;
    const name = m.name || m.user_id?.name || t('applicantFallback');
    appAlert(
      approve ? t('approveJoin') : t('rejectJoin'),
      approve ? t('approveJoinQ', { name }) : t('rejectJoinQ', { name }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: approve ? t('approve') : t('reject'),
          style: approve ? 'default' : 'destructive',
          onPress: async () => {
            try {
              if (approve) await membersApi.approveJoinRequest(workspaceId!, id);
              else await membersApi.rejectJoinRequest(workspaceId!, id);
              refresh();
            } catch (e: any) {
              appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
            }
          },
        },
      ]
    );
  };

  const exitName = (exit: any) =>
    exit.member?.name || exit.member_name || exit.member?.user_id?.name || exit.name || t('memberFallback');
  const exitAmount = (exit: any) => exit.savings_amount ?? exit.net_amount ?? exit.amount ?? exit.payout_amount;

  const decideExit = (exit: any, decision: 'approved' | 'rejected') => {
    const id = exit._id || exit.id;
    const name = exitName(exit);
    appAlert(
      decision === 'approved' ? t('approveExit') : t('rejectExit'),
      decision === 'approved' ? t('approveExitQ', { name }) : t('rejectExitQ', { name }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: decision === 'approved' ? t('approve') : t('reject'),
          style: decision === 'rejected' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await leadershipApi.decideExit(workspaceId!, id, { decision });
              refresh();
            } catch (e: any) {
              appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
            }
          },
        },
      ]
    );
  };

  const disburseExit = (exit: any) => {
    const name = exitName(exit);
    appAlert(t('disburseExit'), t('disburseExitQ', { name, amount: money(exitAmount(exit)) }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('disburse'),
        onPress: async () => {
          try {
            await leadershipApi.disburseExit(workspaceId!, exit._id || exit.id, { disbursement_method: 'mpesa' });
            refresh();
          } catch (e: any) {
            appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
          }
        },
      },
    ]);
  };

  const decideLoan = (loan: any, decision: 'approved' | 'rejected') => {
    appAlert(
      decision === 'approved' ? t('approveLoan') : t('rejectLoan'),
      decision === 'approved' ? t('approveLoanQ', { name: loan.applicant_name || t('thisMember') }) : t('rejectLoanQ', { name: loan.applicant_name || t('thisMember') }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: decision === 'approved' ? t('approve') : t('reject'),
          style: decision === 'rejected' ? 'destructive' : 'default',
          onPress: () => loanActions.decide.mutate({
            loan,
            decision,
            comment: `Decision recorded from the Leadership Desk (${decision}).`,
          }),
        },
      ]
    );
  };

  const decideWithdrawal = (w: any, decision: 'approved' | 'rejected') => {
    const name = w.memberName || w.member_name || w.member?.user_id?.name || w.member_id?.user_id?.name || t('memberFallback');
    appAlert(
      decision === 'approved' ? t('approveWithdrawal') : t('rejectWithdrawal'),
      decision === 'approved' ? t('approveWithdrawalQ', { name, amount: money(w.amount) }) : t('rejectWithdrawalQ', { name }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: decision === 'approved' ? t('approve') : t('reject'),
          style: decision === 'rejected' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await leadershipApi.decideWithdrawal(workspaceId!, w._id || w.id, { decision });
              refresh();
            } catch (e: any) {
              appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
            }
          },
        },
      ]
    );
  };

  const TwoBtns = ({ onApprove, onReject, approveLabel, rejectLabel }: { onApprove: () => void; onReject: () => void; approveLabel?: string; rejectLabel?: string }) => (
    <View style={styles.actionRow}>
      <Pressable style={[styles.btn, styles.btnReject]} onPress={onReject}>
        <Text style={styles.btnRejectText}>{rejectLabel || t('reject')}</Text>
      </Pressable>
      <Pressable style={[styles.btn, styles.btnApprove]} onPress={onApprove}>
        <Text style={styles.btnApproveText}>{approveLabel || t('approve')}</Text>
      </Pressable>
    </View>
  );

  return (
    <DeskScreen
      title={t('deskApprovals')}
      subtitle={totalPending > 0 ? t('itemsPending', { count: totalPending }) : t('allClear')}
      refreshing={signoffsQuery.isRefetching}
      onRefresh={refresh}
    >
      {totalPending === 0 && !signoffsQuery.isLoading && (
        <Card style={styles.clearCard}>
          <Ionicons name="checkmark-circle" size={28} color={colors.green} />
          <Text style={styles.clearTitle}>{t('nothingPending')}</Text>
          <Text style={styles.clearSub}>{t('nothingPendingSub')}</Text>
        </Card>
      )}

      {/* Sign-off requests (incl. plan rule changes) */}
      {signoffs.length > 0 && (
        <>
          <SectionLabel>{t('signoffRequests', { count: signoffs.length })}</SectionLabel>
          {signoffs.map((r) => (
            <Card key={r._id || r.id} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemName} numberOfLines={2}>{r.title || t('approvalRequest')}</Text>
                <Pill label={r.resource_type || r.resourceType || 'request'} tone="violet" />
              </View>
              {!!(r.description || r.metadata?.fields) && (
                <Text style={styles.itemMeta} numberOfLines={3}>{r.description || (r.metadata?.fields || []).join(', ')}</Text>
              )}
              <Text style={styles.itemMeta}>{fmtDate(r.createdAt || r.created_at)}</Text>
              <TwoBtns onApprove={() => decideSignoff(r, 'approved')} onReject={() => decideSignoff(r, 'rejected')} />
            </Card>
          ))}
        </>
      )}

      {/* Loan applications */}
      {loans.length > 0 && (
        <>
          <SectionLabel>{t('loanApps', { count: loans.length })}</SectionLabel>
          {loans.map((loan: any) => (
            <Card key={loan._id || loan.id} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={1}>{loan.member_name || loan.applicant_name || loan.applicant || t('memberFallback')}</Text>
                  <Text style={styles.itemMeta} numberOfLines={1}>
                    {loan.purpose || t('loanFallback')}{loan.duration_months ? ` · ${loan.duration_months} ${t('monthsLower')}` : ''}
                  </Text>
                </View>
                <Text style={styles.itemAmount}>{money(loan.amount ?? loan.requested_amount)}</Text>
              </View>
              <TwoBtns onApprove={() => decideLoan(loan, 'approved')} onReject={() => decideLoan(loan, 'rejected')} />
            </Card>
          ))}
        </>
      )}

      {/* Join requests */}
      {joins.length > 0 && (
        <>
          <SectionLabel>{t('joinRequestsSection', { count: joins.length })}</SectionLabel>
          {joins.map((m: any, i: number) => (
            <Card key={m._id || m.id || i} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={1}>{m.name || m.user_id?.name || t('applicantFallback')}</Text>
                  <Text style={styles.itemMeta}>{m.phone || m.user_id?.phone || ''}</Text>
                </View>
                <Pill label={t('joinRequestBadge')} tone="sky" />
              </View>
              <TwoBtns onApprove={() => decideJoin(m, true)} onReject={() => decideJoin(m, false)} />
            </Card>
          ))}
        </>
      )}

      {/* Withdrawal requests */}
      {withdrawals.length > 0 && (
        <>
          <SectionLabel>{t('withdrawalRequests', { count: withdrawals.length })}</SectionLabel>
          {withdrawals.map((w: any) => (
            <Card key={w._id || w.id} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={1}>{w.memberName || w.member_name || w.member?.user_id?.name || w.member_id?.user_id?.name || t('memberFallback')}</Text>
                  <Text style={styles.itemMeta} numberOfLines={1}>{w.reason || t('savingsWithdrawal')} · {fmtDate(w.createdAt || w.created_at)}</Text>
                </View>
                <Text style={styles.itemAmount}>{money(w.amount)}</Text>
              </View>
              <TwoBtns onApprove={() => decideWithdrawal(w, 'approved')} onReject={() => decideWithdrawal(w, 'rejected')} />
            </Card>
          ))}
        </>
      )}

      {/* Exit requests */}
      {exits.length > 0 && (
        <>
          <SectionLabel>{t('exitRequestsSection', { count: exits.length })}</SectionLabel>
          {exits.map((exit: any, i: number) => {
            const status = exit.status || exit.decision;
            const decided = ['approved', 'disbursed', 'rejected', 'cancelled'].includes(status);
            const payable = exit.can_disburse ?? (status === 'approved');
            const signable = exit.can_sign ?? (!decided && status === 'pending_approval');
            return (
              <Card key={exit._id || exit.id || i} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName} numberOfLines={1}>{exitName(exit)}</Text>
                    <Text style={styles.itemMeta} numberOfLines={1}>{exit.reason || fmtDate(exit.created_at || exit.createdAt)}</Text>
                  </View>
                  {exitAmount(exit) != null && (
                    <Text style={styles.itemAmount}>{money(exitAmount(exit))}</Text>
                  )}
                </View>
                {signable && <TwoBtns onApprove={() => decideExit(exit, 'approved')} onReject={() => decideExit(exit, 'rejected')} />}
                {payable && (
                  <Pressable style={[styles.btn, styles.btnApprove]} onPress={() => disburseExit(exit)}>
                    <Text style={styles.btnApproveText}>{t('disburseExit')}</Text>
                  </Pressable>
                )}
              </Card>
            );
          })}
        </>
      )}

      {/* Disputes shortcut */}
      {openDisputes > 0 && (
        <Pressable style={styles.disputeLink} onPress={() => router.push('/leadership/disputes' as any)}>
          <Ionicons name="flag-outline" size={16} color={colors.orange} />
          <Text style={styles.disputeLinkText}>{t('openDisputesLink', { count: openDisputes })}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.muted} />
        </Pressable>
      )}
    </DeskScreen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  clearCard: { alignItems: 'center', paddingVertical: 28, gap: 8 },
  clearTitle: { fontSize: 16, fontWeight: '900', color: c.ink },
  clearSub: { fontSize: 12, fontWeight: '600', color: c.muted, textAlign: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  itemName: { fontSize: 14, fontWeight: '800', color: c.ink, flex: 1 },
  itemMeta: { fontSize: 11, fontWeight: '600', color: c.muted, marginTop: 2 },
  itemAmount: { fontSize: 14, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  btnApprove: { backgroundColor: colors.green },
  btnReject: { backgroundColor: `${colors.red}14`, borderWidth: 1, borderColor: `${colors.red}30` },
  btnApproveText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  btnRejectText: { color: colors.red, fontSize: 13, fontWeight: '800' },
  disputeLink: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: `${colors.orange}40`, backgroundColor: `${colors.orange}0d`,
  },
  disputeLinkText: { flex: 1, fontSize: 13, fontWeight: '800', color: colors.orange },
}));
