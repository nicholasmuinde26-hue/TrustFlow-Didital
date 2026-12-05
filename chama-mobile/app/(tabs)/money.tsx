import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useWallet } from '../../src/features/finance/hooks';
import { useContributionPlans, useMyObligations } from '../../src/features/contributions/hooks';
import { planCategory, categoryMeta, categoryLabelKey, ContributionCategory } from '../../src/features/contributions/categories';
import { ContributionPlan } from '../../src/features/contributions/api';
import { useMyLoans } from '../../src/features/loans/hooks';
import { useMgrOverview } from '../../src/features/mgr/hooks';
import WalletCard from '../../src/features/finance/components/WalletCard';
import MonthlyInsightsCard from '../../src/features/finance/components/MonthlyInsightsCard';
import StreamCard from '../../src/features/finance/components/StreamCard';
import SmartPaymentChooserSheet from '../../src/features/finance/components/SmartPaymentChooserSheet';
import PaymentSheet, { type PaymentRequest } from '../../src/features/payments/PaymentSheet';
import PayAllSheet from '../../src/features/payments/PayAllSheet';
import { getPendingPayment, reconcilePendingPayment, type PendingPayment } from '../../src/features/payments/pendingPayment';
import { MoneyStreamItem } from '../../src/features/finance/types';
import { colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { canManageSavingsShareout, isPayoutOfficial } from '../../src/permissions/permissions';
import { SkeletonCard } from '../../src/components/Skeleton';
import EmptyState from '../../src/components/EmptyState';
import { ListGroup, ListRow, ServiceTile, type ChipTone } from '../../src/components/kit';
import BusinessMoneyScreen from '../../src/components/BusinessMoneyScreen';
import BurialMoneyScreen from '../../src/components/BurialMoneyScreen';
import { useI18n } from '../../src/i18n/LanguageContext';
import { usePreventScreenCaptureSafe } from '../../src/hooks/usePreventScreenCaptureSafe';
import { ThemeTokens } from '../../src/theme/tokens';

function formatDueDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

function planAmount(plan: ContributionPlan): number {
  return Number(plan.expected_amount ?? plan.amount ?? 0);
}

function planFrequency(plan: ContributionPlan): string {
  return plan.frequency || plan.interval || '';
}

export default function MoneyScreen() {
  const { t } = useI18n();
  // Wallet balances live on this screen — block screenshots/recordings and
  // keep amounts out of the app-switcher preview.
  usePreventScreenCaptureSafe('money-wallet');
  const { activeWorkspace, hasModule, isOfficial, isReadOnly, type, role } = useWorkspace();
  const isChamaBacked = ['chama', 'burial-chama'].includes(type);
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const { data: walletData, isLoading, isRefetching, refetch, isError } = useWallet();
  const plansQuery = useContributionPlans();
  const obligationsQuery = useMyObligations();
  const loansQuery = useMyLoans();
  const mgrQuery = useMgrOverview();

  const [chooserOpen, setChooserOpen] = useState<boolean>(false);
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const [payAllRequests, setPayAllRequests] = useState<PaymentRequest[] | null>(null);
  const [pendingPay, setPendingPay] = useState<PendingPayment | null>(null);
  const [checkingPending, setCheckingPending] = useState(false);

  // Tray refreshes on mount and whenever the payment sheet closes.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const pending = await getPendingPayment();
      if (!cancelled) setPendingPay(pending);
    })();
    return () => { cancelled = true; };
  }, [payRequest]);

  const checkPending = async () => {
    if (checkingPending) return;
    setCheckingPending(true);
    try {
      const outcome = await reconcilePendingPayment();
      setPendingPay(await getPendingPayment());
      if (outcome.status === 'completed') {
        appAlert(t('paymentReceived'), outcome.payment?.label || t('paymentSuccess'));
      } else if (outcome.status === 'failed') {
        appAlert(t('paymentFailed'), t('paymentNotCompleted'));
      } else {
        appAlert(t('stkStagePin'), t('timeoutHint'));
      }
      await Promise.all([refetch(), obligationsQuery.refetch()]);
    } finally {
      setCheckingPending(false);
    }
  };

  const livePlans = useMemo<ContributionPlan[]>(
    () => (Array.isArray(plansQuery.data) ? plansQuery.data : []),
    [plansQuery.data]
  );

  const mgrOverview = mgrQuery.data;
  const mgrCurrentRound = mgrOverview?.currentRound;

  // Modular Streams Synthesis — real dues only
  const streams = useMemo<MoneyStreamItem[]>(() => {
    const list: MoneyStreamItem[] = [];

    // 1. Outstanding contribution obligations across every active plan
    const obligations = Array.isArray(obligationsQuery.data) ? obligationsQuery.data : [];
    obligations.forEach((obligation) => {
      const plan = obligation.__plan;
      const category = planCategory(plan);
      const isRotation = category === 'rotation' && hasModule('mgr');
      const balance = Math.max(
        0,
        Number(obligation.expected_amount ?? 0) - Number(obligation.paid_amount ?? 0)
      );
      const dueDate = formatDueDate(obligation.due_date);
      const meta = categoryMeta(category);
      list.push({
        id: `obligation-${obligation._id || obligation.id}`,
        kind: isRotation ? 'mgr' : 'scheduled',
        title: plan?.name || t('streamContribution'),
        subtitle: `${t(categoryLabelKey(category))}${dueDate ? ` · ${t('duePrefix', { date: dueDate })}` : ''}`,
        icon: isRotation ? 'sync-outline' : meta.icon,
        status: obligation.status === 'overdue' ? 'overdue' : 'due',
        amountDue: balance,
        dueDate: dueDate || undefined,
        actionLabel: t('actionPay'),
        metadata: {
          route: isRotation ? '/mgr' : '/contribute',
          payment: {
            product: isRotation ? 'mgr' : 'contribution',
            title: plan?.name || t('streamContribution'),
            amount: balance,
            obligationId: String(obligation._id || obligation.id || ''),
            planId: plan?._id || plan?.id ? String(plan._id || plan.id) : undefined,
          } satisfies Partial<PaymentRequest>,
        },
      });
    });

    // 2. Member Loans
    if (hasModule('loans')) {
      const liveLoans = Array.isArray(loansQuery.data) ? loansQuery.data : [];
      if (liveLoans.length > 0) {
        liveLoans
          .filter(l => l.status === 'disbursed' || l.status === 'approved')
          .forEach(loan => {
            const balance = loan.balance || loan.amount || 0;
            const loanDueDate = loan.next_due_date || loan.due_date || loan.next_payment_date;
            const due = loanDueDate ? formatDueDate(String(loanDueDate)) : '';
            list.push({
              id: `loan-${loan._id || loan.id}`,
              kind: 'loan',
              title: loan.purpose || t('streamLoan'),
              subtitle: `KES ${balance.toLocaleString()}${due ? ` · ${t('duePrefix', { date: due })}` : ''}`,
              icon: 'hand-left-outline',
              status: 'due',
              amountDue: balance,
              dueDate: due || undefined,
              actionLabel: t('actionRepay'),
              metadata: {
                route: '/contribute',
                payment: {
                  product: 'loanRepayment',
                  title: loan.purpose || t('streamLoan'),
                  amount: balance,
                  loanId: String(loan._id || loan.id || ''),
                } satisfies Partial<PaymentRequest>,
              },
            });
          });
      } else {
        const loanBalance = Number(walletData?.loan?.outstanding_total ?? walletData?.loan?.balance ?? 0);
        if (loanBalance > 0) {
          list.push({
            id: 'loan-stream-wallet',
            kind: 'loan',
            title: t('streamLoan'),
            subtitle: `KES ${loanBalance.toLocaleString()}`,
            icon: 'hand-left-outline',
            status: 'due',
            amountDue: loanBalance,
            actionLabel: t('actionRepay'),
            metadata: { route: '/contribute' },
          });
        }
      }
    }

    // 3. Savings Pool
    if (hasModule('savings')) {
      const savingsBal = Number(walletData?.savings?.total_balance || 0);
      list.push({
        id: 'savings-stream-live',
        kind: 'savings',
        title: t('streamSavings'),
        subtitle: savingsBal > 0 ? t('amountAccumulated', { amount: savingsBal.toLocaleString() }) : undefined,
        icon: 'save-outline',
        status: 'open',
        amountDue: savingsBal,
        actionLabel: t('actionView'),
        metadata: { route: '/savings' },
      });
    }

    // 4. Savings Share-Out (officials who can manage it)
    if (hasModule('savings_shareout') && canManageSavingsShareout(role, type)) {
      list.push({
        id: 'savings-shareout',
        kind: 'savings',
        title: t('streamShareout'),
        subtitle: t('shareoutSub'),
        icon: 'exit-outline',
        status: 'open',
        amountDue: 0,
        actionLabel: t('actionView'),
        metadata: { route: '/savings' },
      });
    }

    return list;
  }, [hasModule, walletData, obligationsQuery.data, loansQuery.data, role, type, t]);

  // Active plans grouped by contribution category
  const plansByCategory = useMemo(() => {
    const groups = new Map<ContributionCategory, ContributionPlan[]>();
    livePlans.forEach((plan) => {
      const category = planCategory(plan);
      const bucket = groups.get(category) || [];
      bucket.push(plan);
      groups.set(category, bucket);
    });
    return Array.from(groups.entries()).map(([category, plans]) => ({
      category,
      meta: categoryMeta(category),
      plans,
    }));
  }, [livePlans]);

  // Due items separation
  const dueItems = useMemo(() => {
    return streams.filter(s => s.status === 'due' || s.status === 'overdue');
  }, [streams]);

  const otherItems = useMemo(() => {
    return streams.filter(s => s.status !== 'due' && s.status !== 'overdue');
  }, [streams]);

  const totalDueAmount = useMemo(() => {
    return dueItems.reduce((acc, curr) => acc + (curr.amountDue || 0), 0);
  }, [dueItems]);

  const mgrSubtitle = useMemo(() => {
    if (!hasModule('mgr')) return null;
    if (mgrQuery.isLoading) return t('mgrLoading');
    if (!mgrOverview?.hasPolicy) return t('mgrNoRotation');
    const round = mgrCurrentRound;
    if (!round) return mgrOverview?.policy?.name || t('mgrActive');
    const recipient =
      round.recipient_id && typeof round.recipient_id === 'object'
        ? round.recipient_id.user_id?.name
        : undefined;
    return `${t('mgrRound', { n: round.round_number })}${recipient ? ` · ${recipient}` : ''}`;
  }, [hasModule, mgrQuery.isLoading, mgrOverview, mgrCurrentRound, t]);

  const requestFromStream = (item: MoneyStreamItem): PaymentRequest | null => {
    const pay = item.metadata?.payment as Partial<PaymentRequest> | undefined;
    if (!pay || !workspaceId || isReadOnly) return null;
    return {
      product: (pay.product as PaymentRequest['product']) || 'contribution',
      title: pay.title || item.title,
      workspaceId: String(workspaceId),
      ownerType: isChamaBacked ? 'Chama' : 'ContributionGroup',
      amount: pay.amount,
      obligationId: pay.obligationId,
      planId: pay.planId,
      loanId: pay.loanId,
      accountReference: activeWorkspace?.name || item.title,
      transactionDescription: `Payment for ${item.title}`,
    };
  };

  const openStream = (item: MoneyStreamItem) => {
    const request = requestFromStream(item);
    if (request) {
      setPayRequest(request);
      return;
    }
    const route = item.metadata?.route || '/contribute';
    router.push(route as any);
  };

  const handleStreamPress = (item: MoneyStreamItem) => {
    openStream(item);
  };

  const handlePlanPress = (plan: ContributionPlan) => {
    const category = planCategory(plan);
    router.push((category === 'rotation' && hasModule('mgr') ? '/mgr' : '/contribute') as any);
  };

  const handlePayAll = () => {
    const requests = dueItems
      .map(requestFromStream)
      .filter((r): r is PaymentRequest => Boolean(r && (r.amount ?? 0) > 0));
    if (requests.length > 1) {
      setPayAllRequests(requests);
    } else if (requests.length === 1) {
      setPayRequest(requests[0]);
    } else {
      router.push('/contribute');
    }
  };

  // Burial chamas get the "Welfare & Cover" money tab — cover status,
  // welfare fund, dues & levies, and burial shortcuts instead of the
  // generic savings/loans money screen.
  if (type === 'burial-chama') {
    return <BurialMoneyScreen />;
  }

  // Business workspaces get a trading-cash view — contribution dues,
  // member wallets and savings streams don't apply to them.
  if (type === 'business') {
    return <BusinessMoneyScreen />;
  }

  return (
    <>
      <Screen padBottom={false}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching || obligationsQuery.isRefetching || mgrQuery.isRefetching}
              onRefresh={async () => {
                await Promise.all([refetch(), obligationsQuery.refetch(), mgrQuery.refetch()]);
              }}
              tintColor={colors.green}
            />
          }
        >
          {/* Header — big title + workspace name, statements on the right */}
          <View style={styles.topBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.pageTitle}>{t('moneyTitle')}</Text>
              <Text style={styles.pageSub} numberOfLines={1}>
                {activeWorkspace?.name || t('myFinances')}
              </Text>
            </View>
            {isChamaBacked && (
              <Pressable
                style={styles.statementsIconBtn}
                onPress={async () => {
                  try {
                    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  } catch {}
                  router.push('/statements' as any);
                }}
                accessibilityRole="button"
                accessibilityLabel={t('viewStatements')}
              >
                <Ionicons name="document-text-outline" size={20} color="#0A3F22" />
              </Pressable>
            )}
          </View>

          {/* 1. Slim Wallet Card (chama-backed workspaces only) */}
          {isChamaBacked && (
            <WalletCard
              balance={walletData?.member_wallet?.available_balance ?? walletData?.member_wallet?.balance ?? 0}
              pendingWithdrawal={walletData?.withdrawals?.total_pending ?? walletData?.pending_payout?.amount ?? 0}
              contributedTotal={Number(walletData?.contributions?.total ?? walletData?.contributions?.my_total_contributions ?? 0)}
              savingsBalance={Number(walletData?.savings?.total_balance || 0)}
              loanOutstanding={Number(walletData?.loan?.outstanding_total ?? walletData?.loan?.balance ?? 0)}
              onTopUp={() => {
                if (!workspaceId || isReadOnly) return;
                setPayRequest({
                  product: 'walletDeposit',
                  title: t('compTopUp'),
                  workspaceId: String(workspaceId),
                  ownerType: isChamaBacked ? 'Chama' : 'ContributionGroup',
                  accountReference: activeWorkspace?.name || t('compWallet'),
                  transactionDescription: `Wallet top-up for ${activeWorkspace?.name || 'chama'}`,
                });
              }}
              onWithdraw={() => {
                const balance = Number(walletData?.member_wallet?.available_balance ?? walletData?.member_wallet?.balance ?? 0);
                if (!workspaceId || isReadOnly || balance <= 0) return;
                setPayRequest({
                  product: 'walletWithdraw',
                  title: t('compWithdraw'),
                  workspaceId: String(workspaceId),
                  ownerType: isChamaBacked ? 'Chama' : 'ContributionGroup',
                  maxAmount: balance,
                  accountReference: activeWorkspace?.name || t('compWallet'),
                  transactionDescription: `Wallet withdrawal for ${activeWorkspace?.name || 'chama'}`,
                });
              }}
              onStatements={() => router.push('/statements' as any)}
              onManagePin={() => router.push('/wallet-pin' as any)}
              onOpen={() => router.push('/wallet' as any)}
            />
          )}

          {/* Pending payment tray — initiated but unconfirmed STK/B2C */}
          {pendingPay && !isReadOnly && (
            <Pressable
              style={({ pressed }) => [styles.pendingTray, pressed && styles.rowPressed]}
              onPress={() => { void checkPending(); }}
              accessibilityRole="button"
            >
              <View style={styles.pendingIcon}>
                <Ionicons name="time-outline" size={18} color={colors.orange} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pendingTitle}>{pendingPay.label || t('pendingPaymentTitle')}</Text>
                <Text style={styles.pendingSub}>
                  {formatKes(pendingPay.amount)} · {pendingPay.phone}
                </Text>
              </View>
              <Text style={styles.pendingAction}>
                {checkingPending ? '…' : t('checkStatus')}
              </Text>
            </Pressable>
          )}

          {/* 2. Single Primary CTA Button (Smart Contextual) */}
          {!isReadOnly && (
            <Pressable
              style={({ pressed }) => [styles.singlePrimaryCta, pressed && styles.pressed]}
              onPress={async () => {
                try {
                  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                } catch {}
                if (totalDueAmount > 0) {
                  handlePayAll();
                } else {
                  setChooserOpen(true);
                }
              }}
              accessibilityRole="button"
            >
              <Text style={styles.singlePrimaryCtaText}>
                {totalDueAmount > 0 ? t('payAmountDue', { amount: formatKes(totalDueAmount) }) : t('makeContribution')}
              </Text>
              <Ionicons name="arrow-forward" size={16} color={colors.white} />
            </Pressable>
          )}

          {/* 3. Due Now Section Header + Pay All Action */}
          {dueItems.length > 0 && (
            <View style={styles.dueSection}>
              <View style={styles.dueHeaderRow}>
                <Text style={styles.dueHeading}>
                  {t('dueNow', { amount: formatKes(totalDueAmount) })}
                </Text>
                {dueItems.length > 1 && (
                  <Pressable onPress={handlePayAll}>
                    <Text style={styles.payAllLink}>{t('payAll')}</Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.streamsList}>
                {dueItems.map(item => (
                  <StreamCard key={item.id} item={item} onPress={handleStreamPress} />
                ))}
              </View>
            </View>
          )}

          {/* 3b. Financial services grid — colored chips, Fines as wide row */}
          <View style={styles.otherSection}>
            <Text style={styles.sectionHeading}>{t('services')}</Text>
            <View style={styles.servicesGrid}>
              {([
                { show: hasModule('contributions'), route: '/contributions', icon: 'cash-outline', label: t('svcContributions'), tone: 'green' },
                { show: hasModule('savings'), route: '/savings', icon: 'save-outline', label: t('svcSavings'), tone: 'teal' },
                { show: hasModule('loans'), route: '/loans', icon: 'hand-left-outline', label: t('svcLoans'), tone: 'amber' },
                { show: hasModule('mgr'), route: '/mgr', icon: 'sync-outline', label: t('svcMgr'), tone: 'teal' },
                { show: hasModule('contributions') && type === 'chama', route: '/chama-contributions', icon: 'heart-outline', label: t('svcChamaContributions'), tone: 'green' },
                { show: hasModule('withdrawals'), route: '/withdrawals', icon: 'arrow-up-circle-outline', label: t('svcWithdrawals'), tone: 'teal' },
                { show: hasModule('payouts') && isPayoutOfficial(role, type), route: '/payouts', icon: 'send-outline', label: t('svcPayouts'), tone: 'amber' },
                { show: hasModule('fundraising') && isChamaBacked, route: '/chama/fundraising', icon: 'megaphone-outline', label: t('svcHarambee'), tone: 'green' },
                { show: !isChamaBacked && type === 'contribution-group', route: '/group-fund', icon: 'flag-outline', label: t('groupFund'), tone: 'green' },
                { show: !isChamaBacked && type === 'contribution-group', route: '/group-updates', icon: 'receipt-outline', label: t('groupUpdatesTitle'), tone: 'teal' },
              ] as const)
                .filter((s) => s.show)
                .map((s) => (
                  <ServiceTile
                    key={s.route}
                    icon={s.icon as any}
                    tone={s.tone as ChipTone}
                    label={s.label}
                    onPress={() => router.push(s.route as any)}
                  />
                ))}
              {type === 'chama' && (
                <ServiceTile
                  wide
                  icon="alert-circle-outline"
                  tone="red"
                  label={t('svcFines')}
                  onPress={() => router.push('/fines' as any)}
                />
              )}
            </View>
          </View>

          {/* 3b2. Monthly insights — contributions vs savings, last 6 months */}
          {isChamaBacked && <MonthlyInsightsCard />}

          {/* 3c. Books & Statements — permission-driven (spec §5) */}
          <View style={styles.otherSection}>
            <Text style={styles.sectionHeading}>{t('booksStatements')}</Text>
            <ListGroup>
              {isChamaBacked && (
                <ListRow
                  title={t('myTransactions')}
                  subtitle={t('myTransactionsSub')}
                  onPress={() => router.push('/statements' as any)}
                />
              )}
              <ListRow
                title={t('contributionRecords')}
                subtitle={t('contributionRecordsSub')}
                onPress={() => router.push('/contributions' as any)}
              />
              {!isChamaBacked && type === 'contribution-group' && (
                <ListRow
                  title={t('groupUpdatesTitle')}
                  subtitle={t('groupUpdatesSub')}
                  onPress={() => router.push('/group-updates' as any)}
                />
              )}
            </ListGroup>
            {isOfficial && isChamaBacked && (
              <>
                <Pressable
                  style={({ pressed }) => [styles.groupBooksCard, pressed && { opacity: 0.85 }]}
                  onPress={() => router.push('/ledger')}
                  accessibilityRole="button"
                >
                  <Ionicons name="book-outline" size={20} color={colors.green} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.groupBooksTitle}>{t('groupBooks')}</Text>
                    <Text style={styles.groupBooksDesc}>{t('groupBooksDesc')}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                </Pressable>
                <ListGroup>
                  <ListRow
                    title={t('bankAccounts')}
                    subtitle={t('bankAccountsSub')}
                    onPress={() => router.push('/bank-accounts' as any)}
                  />
                  <ListRow
                    title={t('reconciliation')}
                    subtitle={t('reconciliationSub')}
                    onPress={() => router.push('/reconciliation' as any)}
                  />
                  <ListRow
                    title={t('adjustments')}
                    subtitle={t('adjustmentsSub')}
                    onPress={() => router.push('/adjustments' as any)}
                  />
                </ListGroup>
              </>
            )}
          </View>

          {/* 4. Active Contributions grouped by category */}
          {plansByCategory.length > 0 && (
            <View style={styles.otherSection}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>{t('yourContributions')}</Text>
                <Pressable onPress={() => router.push('/contributions' as any)}>
                  <Text style={styles.seeAllLink}>{t('seeAll')}</Text>
                </Pressable>
              </View>
              {plansByCategory.map(group => (
                <View key={group.category} style={styles.categoryGroup}>
                  <View style={styles.categoryHeader}>
                    <Ionicons name={group.meta.icon as any} size={14} color={colors.green} />
                    <Text style={styles.categoryLabel}>{t(categoryLabelKey(group.category)).toUpperCase()}</Text>
                  </View>
                  <View style={styles.listCard}>
                    {group.plans.map((plan, idx) => {
                      const amount = planAmount(plan);
                      const freq = planFrequency(plan);
                      return (
                        <View key={String(plan._id || plan.id)}>
                          <Pressable
                            style={({ pressed }) => [styles.planRow, pressed && styles.rowPressed]}
                            onPress={() => handlePlanPress(plan)}
                            accessibilityRole="button"
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.planName} numberOfLines={1}>{plan.name}</Text>
                              <Text style={styles.planSub} numberOfLines={1}>
                                {amount > 0 ? formatKes(amount) : t('flexible')}
                                {freq ? ` · ${freq}` : ''}
                              </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                          </Pressable>
                          {idx < group.plans.length - 1 && <View style={styles.divider} />}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* 5. Merry-Go-Round entry point */}
          {hasModule('mgr') && (
            <Pressable
              style={({ pressed }) => [styles.mgrCard, pressed && styles.rowPressed]}
              onPress={async () => {
                try {
                  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                } catch {}
                router.push('/mgr' as any);
              }}
              accessibilityRole="button"
            >
              <View style={styles.mgrIcon}>
                <Ionicons name="sync-outline" size={20} color={colors.green} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.mgrTitle}>{t('svcMgr')}</Text>
                <Text style={styles.mgrSub} numberOfLines={1}>{mgrSubtitle}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          )}

          {/* 6. Other Streams (Savings, etc.) */}
          {otherItems.length > 0 && (
            <View style={styles.otherSection}>
              <Text style={styles.sectionHeading}>{t('other')}</Text>
              <View style={styles.streamsList}>
                {otherItems.map(item => (
                  <StreamCard key={item.id} item={item} onPress={handleStreamPress} />
                ))}
              </View>
            </View>
          )}

          {isLoading && <SkeletonCard />}

          {!isLoading && streams.length === 0 && livePlans.length === 0 && (
            <EmptyState
              icon="checkmark-done-circle-outline"
              title={t('emptyMoneyTitle')}
              description={t('emptyMoneyDesc')}
            />
          )}

          {isError && (
            <Text style={styles.errorText}>{t('refreshError')}</Text>
          )}
        </ScrollView>
      </Screen>

      {/* Smart Payment Chooser Bottom Sheet */}
      <SmartPaymentChooserSheet
        visible={chooserOpen}
        onClose={() => setChooserOpen(false)}
        streams={streams}
        onSelect={(stream) => {
          openStream(stream);
        }}
        onPayAllDue={() => {
          handlePayAll();
        }}
      />

      {/* Shared payment engine sheet */}
      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => setPayRequest(null)}
      />

      {/* Sequential batch payment for "Pay all due" */}
      <PayAllSheet
        requests={payAllRequests || []}
        onClose={() => setPayAllRequests(null)}
        onDone={() => setPayAllRequests(null)}
      />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 32 },
  groupBooksCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 16,
    padding: 14,
    marginTop: 10,
  },
  groupBooksTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  groupBooksDesc: { color: c.muted, fontSize: 12, marginTop: 2 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: { color: '#0A3F22', fontSize: 28, fontWeight: '800', letterSpacing: -0.5, lineHeight: 34 },
  pageSub: { color: c.muted, fontSize: 13, marginTop: 2 },
  statementsIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: c.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A3F22', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  pendingTray: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    borderRadius: 16,
    padding: 14,
  },
  pendingIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#ffedd5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  pendingSub: { color: c.muted, fontSize: 12, marginTop: 2 },
  pendingAction: { color: c.green, fontSize: 13, fontWeight: '800' },
  singlePrimaryCta: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: c.green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  singlePrimaryCtaText: {
    color: c.white,
    fontSize: 15,
    fontWeight: '800',
  },
  dueSection: {
    gap: 10,
  },
  dueHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  dueHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: c.ink,
  },
  payAllLink: {
    fontSize: 13,
    fontWeight: '800',
    color: c.green,
  },
  otherSection: {
    gap: 10,
    marginTop: 4,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: c.muted,
    paddingLeft: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 2,
  },
  seeAllLink: {
    fontSize: 12,
    fontWeight: '800',
    color: c.green,
  },
  servicesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  serviceTile: {
    flexGrow: 1,
    flexBasis: '30%',
    alignItems: 'center',
    gap: 8,
    backgroundColor: c.white,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 6,
    minHeight: 96,
    shadowColor: '#0A3F22', shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  serviceTileWide: {
    flexGrow: 1,
    flexBasis: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.white,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    shadowColor: '#0A3F22', shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  serviceChip: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceLabel: {
    color: '#0A3F22',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 15,
  },
  categoryGroup: {
    gap: 6,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 2,
  },
  categoryLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: c.muted,
  },
  listCard: {
    backgroundColor: c.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.line,
    overflow: 'hidden',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  rowPressed: {
    backgroundColor: c.paper,
  },
  planName: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  planSub: {
    color: c.muted,
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: c.line,
    marginLeft: 16,
  },
  mgrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.line,
    padding: 14,
  },
  mgrIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mgrTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  mgrSub: {
    color: c.muted,
    fontSize: 12,
    marginTop: 2,
  },
  streamsList: {
    gap: 8,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  errorText: {
    color: c.red,
    textAlign: 'center',
    padding: 10,
    fontSize: 13,
  },
}));
