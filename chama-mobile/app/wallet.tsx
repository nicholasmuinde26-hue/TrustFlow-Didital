import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import WalletCard from '../src/features/finance/components/WalletCard';
import { useWallet } from '../src/features/finance/hooks';
import type { WalletData } from '../src/features/finance/api';
import PaymentSheet, { type PaymentRequest } from '../src/features/payments/PaymentSheet';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

// Dedicated Member Wallet screen — mirrors the web /finance/wallet page:
// personal wallet hero + activity, then the member's position inside the
// chama (contributions, savings by plan, loan, pending withdrawals).

const ENTRY_LIMIT = 15;

function fmtDateTime(value?: string) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function entryMeta(entry: any, t: (k: any) => string) {
  if (entry?.type === 'deposit') return { title: t('walletTopUpFromMpesa'), direction: 'in' as const };
  if (entry?.type === 'withdrawal') return { title: t('walletSentToMpesa'), direction: 'out' as const };
  return { title: t('walletDisbursement'), direction: 'in' as const };
}

function entryStatusKey(status?: string) {
  if (status === 'completed') return 'walletStatusCompleted';
  if (status === 'failed') return 'statusFailed';
  return 'statusProcessing';
}

export default function WalletScreen() {
  const { t } = useI18n();
  const { activeWorkspace, type, isReadOnly } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isChamaBacked = ['chama', 'burial-chama'].includes(type);

  const walletQuery = useWallet();
  const wallet = walletQuery.data;
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);

  const memberWallet = (wallet?.member_wallet || {}) as NonNullable<WalletData['member_wallet']>;
  const entries: any[] = Array.isArray(memberWallet.entries) ? memberWallet.entries : [];
  const isFull = wallet?.scope === 'full';

  const contributions = wallet?.contributions || {};
  const contributedTotal = Number(contributions.my_total_contributions ?? contributions.total ?? 0);
  const paymentCount = Number(contributions.my_payment_count ?? contributions.payment_count ?? 0);
  const recentPayments: any[] = contributions.my_recent_activity || contributions.recent_activity || [];

  const savingsPlans = useMemo(
    () => (Array.isArray(wallet?.savings?.plans) ? wallet!.savings!.plans! : []),
    [wallet]
  );
  const withdrawalItems = useMemo(
    () => (Array.isArray(wallet?.withdrawals?.items) ? wallet!.withdrawals!.items! : []),
    [wallet]
  );

  const openPay = (product: 'walletDeposit' | 'walletWithdraw') => {
    if (!workspaceId || isReadOnly) return;
    const balance = Number(memberWallet.available_balance ?? memberWallet.balance ?? 0);
    setPayRequest({
      product,
      title: product === 'walletDeposit' ? t('compTopUp') : t('compWithdraw'),
      workspaceId: String(workspaceId),
      ownerType: isChamaBacked ? 'Chama' : 'ContributionGroup',
      maxAmount: product === 'walletWithdraw' ? balance : undefined,
      accountReference: activeWorkspace?.name || t('compWallet'),
      transactionDescription: `${product === 'walletDeposit' ? t('compTopUp') : t('compWithdraw')} — ${activeWorkspace?.name || 'chama'}`,
    });
  };

  const stats = useMemo(() => {
    const list: { key: string; label: string; value: string; foot?: string; warn?: boolean }[] = [
      {
        key: 'contributions',
        label: t('walletMyContributions'),
        value: formatKes(contributedTotal),
        foot: `${paymentCount} payment${paymentCount === 1 ? '' : 's'}`,
      },
    ];
    if (isFull) {
      list.push(
        {
          key: 'savings',
          label: t('walletMySavings'),
          value: formatKes(wallet?.savings?.total_balance ?? 0),
          foot: `${formatKes(wallet?.savings?.total_available_to_withdraw ?? 0)} ${t('walletAvailableToWithdraw')}`,
        },
        {
          key: 'loan',
          label: t('walletLoanOutstanding'),
          value: formatKes(wallet?.loan?.outstanding_total ?? 0),
          foot: wallet?.loan?.active_loan?.status ? String(wallet.loan.active_loan.status) : undefined,
          warn: Number(wallet?.loan?.outstanding_total ?? 0) > 0,
        },
        {
          key: 'pending',
          label: t('walletPendingWithdrawal'),
          value: formatKes(wallet?.withdrawals?.total_pending ?? 0),
          foot: `${withdrawalItems.length} request${withdrawalItems.length === 1 ? '' : 's'} pending`,
          warn: Number(wallet?.withdrawals?.total_pending ?? 0) > 0,
        }
      );
    }
    return list;
  }, [contributedTotal, paymentCount, isFull, wallet, withdrawalItems.length, t]);

  if (!isChamaBacked) {
    return (
      <Screen>
        <ScreenHeader title={t('compWallet')} />
        <EmptyState icon="wallet-outline" title={t('walletNoTransactions')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={t('compWallet')} subtitle={t('walletInChamaSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={walletQuery.isRefetching}
            onRefresh={() => void walletQuery.refetch()}
            tintColor={colors.green}
          />
        }
      >
        {walletQuery.isLoading && !wallet ? (
          <LoadingSkeleton />
        ) : walletQuery.isError || !wallet ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={() => void walletQuery.refetch()}
          />
        ) : (
          <>
            <WalletCard
              balance={Number(memberWallet.available_balance ?? memberWallet.balance ?? 0)}
              pendingWithdrawal={Number(wallet?.withdrawals?.total_pending ?? wallet?.pending_payout?.amount ?? 0)}
              contributedTotal={contributedTotal}
              savingsBalance={Number(wallet?.savings?.total_balance || 0)}
              onTopUp={() => openPay('walletDeposit')}
              onWithdraw={() => openPay('walletWithdraw')}
              onStatements={() => router.push('/statements' as any)}
              onManagePin={() => router.push('/wallet-pin' as any)}
            />

            {/* In this chama */}
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>{t('walletInChama')}</Text>
              <View style={styles.statGrid}>
                {stats.map((s) => (
                  <Card key={s.key} style={styles.statCard}>
                    <Text style={styles.statLabel}>{s.label}</Text>
                    <Text style={[styles.statValue, s.warn && { color: colors.orange }]}>{s.value}</Text>
                    {s.foot ? <Text style={styles.statFoot}>{s.foot}</Text> : null}
                  </Card>
                ))}
              </View>
              {!isFull && (
                <Text style={styles.scopeNote}>
                  Savings, loans, payouts and withdrawals aren&apos;t tracked for this workspace type — only your contributions are shown above.
                </Text>
              )}
            </View>

            {/* Pending withdrawal requests */}
            {isFull && withdrawalItems.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionHeading}>{t('walletPendingRequests')}</Text>
                <Card style={styles.listCard}>
                  {withdrawalItems.map((item, idx) => (
                    <View key={item.id || idx}>
                      {idx > 0 && <View style={styles.divider} />}
                      <View style={styles.listRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.listTitle}>
                            {formatKes(item.amount)}
                            {item.reason ? ` · ${item.reason}` : ''}
                          </Text>
                          <Text style={styles.listSub}>{fmtDateTime(item.requested_at)}</Text>
                        </View>
                        <View style={[styles.chip, { backgroundColor: colors.orange + '22' }]}>
                          <Text style={[styles.chipText, { color: colors.orange }]}>{t('statusPending')}</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </Card>
              </View>
            )}

            {/* Savings by plan */}
            {isFull && savingsPlans.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionHeading}>{t('walletSavingsByPlan')}</Text>
                <Card style={styles.listCard}>
                  {savingsPlans.map((plan, idx) => (
                    <View key={plan.plan_id || idx}>
                      {idx > 0 && <View style={styles.divider} />}
                      <View style={styles.listRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.listTitle}>{plan.plan_name}</Text>
                          <Text style={styles.listSub}>
                            {t('balanceLabel', { amount: formatKes(plan.balance) })}
                            {Number(plan.pending_withdrawal) > 0
                              ? ` · ${formatKes(plan.pending_withdrawal)} pending`
                              : ''}
                          </Text>
                        </View>
                        <Text style={styles.listAmount}>{formatKes(plan.available_to_withdraw)} {t('walletAvailableToWithdraw')}</Text>
                      </View>
                    </View>
                  ))}
                </Card>
              </View>
            )}
            {isFull && savingsPlans.length === 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionHeading}>{t('walletSavingsByPlan')}</Text>
                <Card style={styles.listCard}>
                  <Text style={styles.emptyNote}>{t('walletNoSavingsPlan')}</Text>
                </Card>
              </View>
            )}

            {/* Wallet transactions */}
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>{t('walletTransactions')}</Text>
              {entries.length === 0 ? (
                <Card style={styles.listCard}>
                  <Text style={styles.emptyNote}>{t('walletNoTransactions')}</Text>
                </Card>
              ) : (
                <Card style={styles.listCard}>
                  {entries.slice(0, ENTRY_LIMIT).map((entry, idx) => {
                    const meta = entryMeta(entry, t);
                    const failed = entry?.status === 'failed';
                    const pending = entry?.status === 'pending';
                    return (
                      <View key={entry?._id || idx}>
                        {idx > 0 && <View style={styles.divider} />}
                        <View style={styles.listRow}>
                          <View style={[styles.entryIcon, { backgroundColor: meta.direction === 'in' ? colors.green + '18' : colors.muted + '22' }]}>
                            <Ionicons
                              name={meta.direction === 'in' ? 'arrow-down-outline' : 'arrow-up-outline'}
                              size={16}
                              color={meta.direction === 'in' ? colors.green : colors.muted}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.listTitle, failed && { textDecorationLine: 'line-through' }]}>{meta.title}</Text>
                            <Text style={styles.listSub}>
                              {fmtDateTime(entry?.createdAt || entry?.created_at)}
                              {entry?.status && entry.status !== 'completed' ? ` · ${t(entryStatusKey(entry.status) as any)}` : ''}
                            </Text>
                          </View>
                          <Text style={[styles.listAmount, meta.direction === 'out' && { color: colors.ink }, failed && { color: colors.muted }]}>
                            {meta.direction === 'in' ? '+' : '−'}{formatKes(entry?.amount)}
                          </Text>
                          {pending ? <Ionicons name="time-outline" size={14} color={colors.orange} /> : null}
                        </View>
                      </View>
                    );
                  })}
                </Card>
              )}
            </View>

            {/* Contribution payments */}
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>{t('walletContributionPayments')}</Text>
              {recentPayments.length === 0 ? (
                <Card style={styles.listCard}>
                  <Text style={styles.emptyNote}>{t('walletNoPayments')}</Text>
                </Card>
              ) : (
                <Card style={styles.listCard}>
                  {recentPayments.slice(0, 8).map((p: any, idx: number) => (
                    <View key={p.id || p._id || idx}>
                      {idx > 0 && <View style={styles.divider} />}
                      <View style={styles.listRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.listTitle}>{formatKes(p.amount)}</Text>
                          <Text style={styles.listSub}>
                            {p.method || '—'}
                            {p.reference ? ` · ${p.reference}` : ''}
                            {` · ${fmtDateTime(p.paid_at || p.createdAt)}`}
                          </Text>
                        </View>
                        <View style={[styles.chip, { backgroundColor: colors.green + '22' }]}>
                          <Text style={[styles.chipText, { color: colors.green }]}>{t('statusPaid')}</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </Card>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => {
          setPayRequest(null);
          void walletQuery.refetch();
        }}
      />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 20 },
  section: { gap: 8 },
  sectionHeading: {
    color: c.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flexGrow: 1, flexBasis: '47%', padding: 14, gap: 4 },
  statLabel: { color: c.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  statValue: { color: c.ink, fontSize: 18, fontWeight: '900' },
  statFoot: { color: c.muted, fontSize: 11, fontWeight: '600' },
  scopeNote: { color: c.muted, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  listCard: { paddingHorizontal: 4 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 12 },
  listTitle: { color: c.ink, fontSize: 14, fontWeight: '700' },
  listSub: { color: c.muted, fontSize: 11, fontWeight: '600', marginTop: 2 },
  listAmount: { color: c.green, fontSize: 14, fontWeight: '800' },
  entryIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  chipText: { fontSize: 10, fontWeight: '800' },
  divider: { height: 1, backgroundColor: c.line, marginHorizontal: 12 },
  emptyNote: { color: c.muted, fontSize: 13, fontWeight: '600', textAlign: 'center', paddingVertical: 20 },
}));
