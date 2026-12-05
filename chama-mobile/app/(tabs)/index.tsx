import React, { useMemo, useState } from 'react';
import {
  Image, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../../src/auth/AuthContext';
import { useMobileNav } from '../../src/navigation/useMobileNav';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useWallet } from '../../src/features/finance/hooks';
import { useMyObligations } from '../../src/features/contributions/hooks';
import { useMgrOverview } from '../../src/features/mgr/hooks';
import { useWorkspaceDashboard } from '../../src/features/members/useWorkspaceDashboard';
import { useMyGroupInvitations } from '../../src/features/groupInvitations/hooks';
import WorkspaceSwitcherSheet from '../../src/components/WorkspaceSwitcherSheet';
import NeedsYouCard from '../../src/components/NeedsYouCard';
import GroupHomeScreen from '../../src/components/GroupHomeScreen';
import BusinessHomeScreen from '../../src/components/BusinessHomeScreen';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { SkeletonCard } from '../../src/components/Skeleton';
import QueuedActionsBanner from '../../src/components/QueuedActionsBanner';
import { useI18n } from '../../src/i18n/LanguageContext';
import { toggleWalletVisibility, useWalletVisibility, walletActivity } from '../../src/features/finance/walletVisibility';
import { usePersonalSummary } from '../../src/features/personal/hooks';
import { useMyCoverage } from '../../src/features/burial/hooks';
import { MyCoverage } from '../../src/features/burial/api';
import { I18nKey, I18nParams } from '../../src/constants/i18n';
import PaymentSheet, { type PaymentRequest } from '../../src/features/payments/PaymentSheet';
import PayAllSheet from '../../src/features/payments/PayAllSheet';
import { planCategory } from '../../src/features/contributions/categories';
import { ThemeTokens } from '../../src/theme/tokens';

function timeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatShortDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatToday(): string {
  return new Date().toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long' });
}

type AttentionTone = 'danger' | 'warn' | 'info';

// Burial cover status → display meta for the Home cover card.
const COVER_META: Record<string, { key: I18nKey; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  covered:              { key: 'coverCovered',        color: '#0F7A2E', bg: '#E3F6E7', icon: 'shield-checkmark' },
  waiting_period:       { key: 'coverWaiting',        color: '#B45309', bg: '#FFF1E2', icon: 'time' },
  at_risk:              { key: 'coverAtRiskArrears',  color: '#B45309', bg: '#FFF1E2', icon: 'alert-circle' },
  out_of_good_standing: { key: 'coverOutOfStanding',  color: '#A3330F', bg: '#FBE3DC', icon: 'alert-circle' },
  lapsed:               { key: 'coverLapsed',         color: '#A3330F', bg: '#FBE3DC', icon: 'close-circle' },
};

function coverSubtitle(coverage: MyCoverage, t: (k: I18nKey, v?: I18nParams) => string, kes: (n: number) => string): string {
  const arrears = Number(coverage.arrears_amount || 0);
  if (arrears > 0) {
    return t('arrearsLine', { amount: kes(arrears), months: coverage.arrears_months ?? 0 });
  }
  if (coverage.status === 'waiting_period' && coverage.days_remaining != null) {
    return t('coverStartsIn', { days: coverage.days_remaining });
  }
  if (coverage.covered_since) {
    const d = new Date(coverage.covered_since);
    if (!Number.isNaN(d.getTime())) {
      return t('coveredSince', { date: d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) });
    }
  }
  return '';
}

type AttentionItem = {
  id: string;
  icon: string;
  title: string;
  subtitle?: string;
  route: string;
  tone: AttentionTone;
  payable?: boolean;
};

const TONE_STYLES: Record<AttentionTone, { bg: string; fg: string }> = {
  danger: { bg: '#FBE3DC', fg: '#A3330F' },
  warn: { bg: '#FFF1E2', fg: '#B45309' },
  info: { bg: '#E8F3FF', fg: '#1D4ED8' },
};

export default function HomeScreen() {
  const { user, workspace } = useAuth();
  const { t } = useI18n();
  const { isOfficial } = useMobileNav();
  const { hasModule: wsHasModule, type, activeWorkspace, isReadOnly } = useWorkspace();
  const isChamaBacked = ['chama', 'burial-chama'].includes(type);
  const isBurial = type === 'burial-chama';

  const [switcherOpen, setSwitcherOpen] = useState(false);

  const wallet = useWallet();
  const obligationsQuery = useMyObligations();
  const mgrQuery = useMgrOverview();
  const dashboardQuery = useWorkspaceDashboard();
  const invitesQuery = useMyGroupInvitations();
  const personalSummary = usePersonalSummary();
  const coverageQuery = useMyCoverage(isBurial);

  const insets = useSafeAreaInsets();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id || workspace?._id || workspace?.id;

  const walletData = wallet.data;
  const firstName = user?.name?.trim().split(/\s+/)[0] || t('friendFallback');

  const contributionTotal = Number(
    walletData?.contributions?.my_total_contributions ?? walletData?.contributions?.total ?? 0
  );
  const savingsBalance = Number(walletData?.savings?.total_balance || 0);
  const loanOutstanding = Number(walletData?.loan?.outstanding_total ?? 0);
  const pendingWithdrawal = Number(walletData?.withdrawals?.total_pending ?? 0);
  const balanceHidden = !useWalletVisibility();
  const fmt = (n: number) => (balanceHidden ? '••••••' : formatKes(n));
  const fmtNum = (n: number) =>
    balanceHidden ? '••••••' : Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 0 });

  // ── Section 2: What needs attention ──────────────────────────────
  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    const obligations = Array.isArray(obligationsQuery.data) ? obligationsQuery.data : [];
    const overdue = obligations.filter((o) => o.status === 'overdue');
    const dueSoon = obligations.filter((o) => o.status !== 'overdue');
    if (overdue.length > 0) {
      const total = overdue.reduce((acc, o) => acc + Math.max(0, Number(o.expected_amount ?? 0) - Number(o.paid_amount ?? 0)), 0);
      items.push({
        id: 'overdue',
        icon: 'alert-circle-outline',
        title: `${overdue.length} overdue contribution${overdue.length > 1 ? 's' : ''}`,
        subtitle: balanceHidden ? '••••••' : formatKes(total),
        route: '/contributions',
        tone: 'danger',
        payable: true,
      });
    } else if (dueSoon.length > 0) {
      const next = dueSoon
        .map((o) => o.due_date)
        .filter(Boolean)
        .sort()[0];
      items.push({
        id: 'due',
        icon: 'calendar-outline',
        title: `${dueSoon.length} contribution${dueSoon.length > 1 ? 's' : ''} due`,
        subtitle: next ? `Next ${formatShortDate(next)}` : undefined,
        route: '/contributions',
        tone: 'warn',
        payable: true,
      });
    }

    const mgr = mgrQuery.data;
    const mgrRound = mgr?.currentRound;
    if (mgr?.hasPolicy && mgrRound && ['collecting', 'target_reached'].includes(mgrRound.status)) {
      items.push({
        id: 'mgr',
        icon: 'sync-outline',
        title: `MGR round #${mgrRound.round_number} collecting`,
        subtitle: mgrRound.due_date ? `Due ${formatShortDate(mgrRound.due_date)}` : undefined,
        route: '/mgr',
        tone: 'info',
        payable: true,
      });
    }

    if (loanOutstanding > 0) {
      items.push({
        id: 'loan',
        icon: 'hand-left-outline',
        title: 'Loan repayment outstanding',
        subtitle: balanceHidden ? '••••••' : formatKes(loanOutstanding),
        route: '/(tabs)/money',
        tone: 'warn',
      });
    }

    if (pendingWithdrawal > 0) {
      items.push({
        id: 'withdrawal',
        icon: 'time-outline',
        title: 'Withdrawal pending review',
        subtitle: balanceHidden ? '••••••' : formatKes(pendingWithdrawal),
        route: '/statements',
        tone: 'info',
      });
    }

    const pendingInvites = invitesQuery.data || [];
    if (pendingInvites.length > 0) {
      items.push({
        id: 'group-invites',
        icon: 'mail-outline',
        title: pendingInvites.length === 1
          ? t('groupInvitesTitle')
          : t('pendingGroupInvites', { count: pendingInvites.length }),
        subtitle: t('groupInvitesSub'),
        route: '/group-invitations',
        tone: 'info',
      });
    }

    return items.slice(0, 4);
  }, [obligationsQuery.data, mgrQuery.data, loanOutstanding, pendingWithdrawal, invitesQuery.data, balanceHidden, t]);

  const dashStats = dashboardQuery.data?.stats;
  const memberCount = dashStats?.memberCount;
  const paidPct = memberCount
    ? Math.round(((dashStats?.paidCount ?? 0) / memberCount) * 100)
    : null;
  const nextMeeting = dashboardQuery.data?.upcoming?.[0];
  const nextMeetingDay = nextMeeting?.startsAt
    ? new Date(nextMeeting.startsAt).toLocaleDateString('en-KE', { weekday: 'short' })
    : '—';

  // Burial cover card — member's welfare status at a glance.
  const coverage = coverageQuery.data;
  const coverMeta = coverage ? COVER_META[coverage.status] || null : null;
  const coverSub = coverage && coverMeta ? coverSubtitle(coverage, t, fmt) : '';

  const quickActions = [
    { key: 'contribute', label: t('quickContribute'), icon: 'cash-outline', route: '/contribute' },
    { key: 'loans', label: t('quickLoans'), icon: 'hand-left-outline', route: '/loans', show: wsHasModule('loans') },
    { key: 'withdraw', label: t('quickWithdraw'), icon: 'arrow-up-circle-outline', route: '/withdrawals', show: isChamaBacked && wsHasModule('withdrawals') },
    { key: 'statement', label: t('quickStatement'), icon: 'document-text-outline', route: '/statements', show: isChamaBacked },
  ].filter((a) => a.show !== false);

  const openSwitcher = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setSwitcherOpen(true);
  };

  const openDesk = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
    router.push('/leadership' as any);
  };

  // Direct-pay from attention cards — same request shape Money builds.
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const [payAllRequests, setPayAllRequests] = useState<PaymentRequest[] | null>(null);

  const buildPayRequests = (): PaymentRequest[] => {
    if (!workspaceId || isReadOnly) return [];
    const ownerType = isChamaBacked ? 'Chama' : 'ContributionGroup';
    const obligations = Array.isArray(obligationsQuery.data) ? obligationsQuery.data : [];
    return obligations
      .map((obligation: any): PaymentRequest | null => {
        const plan = obligation.__plan;
        const balance = Math.max(0, Number(obligation.expected_amount ?? 0) - Number(obligation.paid_amount ?? 0));
        if (balance <= 0) return null;
        const isRotation = planCategory(plan) === 'rotation' && wsHasModule('mgr');
        return {
          product: isRotation ? 'mgr' : 'contribution',
          title: plan?.name || t('streamContribution'),
          amount: balance,
          obligationId: String(obligation._id || obligation.id || ''),
          planId: plan?._id || plan?.id ? String(plan._id || plan.id) : undefined,
          workspaceId: String(workspaceId),
          ownerType,
          accountReference: activeWorkspace?.name || t('compWallet'),
          transactionDescription: `Payment for ${plan?.name || 'contribution'}`,
        };
      })
      .filter((r): r is PaymentRequest => Boolean(r));
  };

  // "Pay all due" banner — only when something is actually overdue.
  const overdueAttention = attentionItems.find((i) => i.id === 'overdue');

  const handleAttentionPay = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    const requests = buildPayRequests();
    if (requests.length > 1) {
      setPayAllRequests(requests);
    } else if (requests.length === 1) {
      setPayRequest(requests[0]);
    } else {
      router.push('/contribute' as any);
    }
  };

  const go = async (route: string) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    router.push(route as any);
  };

  const isRefreshing = wallet.isRefetching || obligationsQuery.isRefetching || dashboardQuery.isRefetching;

  // Contribution groups and businesses get their own home surfaces —
  // the chama layout below is wallet/savings/loans-centric and would
  // render empty cards or resolve the wrong owner type.
  if (type === 'contribution-group') {
    return <GroupHomeScreen />;
  }
  if (type === 'business') {
    return <BusinessHomeScreen />;
  }

  const walletBalanceValue = Number(
    walletData?.member_wallet?.available_balance ?? walletData?.member_wallet?.balance ?? 0
  );

  return (
    <View style={styles.root}>
      <Screen padBottom={false} style={styles.screenFill}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={async () => {
                await Promise.all([wallet.refetch(), obligationsQuery.refetch(), dashboardQuery.refetch(), mgrQuery.refetch()]);
              }}
              tintColor={colors.green}
            />
          }
        >
          {/* Header — gradient avatar, greeting stack, search + desk actions */}
          <View style={styles.top}>
            <Pressable
              onPress={() => go('/profile')}
              accessibilityRole="button"
              accessibilityLabel={user?.name || t('a11yProfile')}
            >
              <LinearGradient
                colors={['#0F7A2A', '#0A3F22']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.avatar}
              >
                {user?.avatar_url ? (
                  <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarText}>{firstName.slice(0, 1).toUpperCase()}</Text>
                )}
              </LinearGradient>
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.greeting}>{timeGreeting()}</Text>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{firstName}</Text>
                <View style={styles.nameUnderline} />
              </View>
              <Text style={styles.dateLine}>{formatToday()}</Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => go('/search')}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.rowPressed]}
                accessibilityRole="button"
                accessibilityLabel={t('a11ySearch')}
                hitSlop={6}
              >
                <Ionicons name="search" size={20} color={colors.ink} />
              </Pressable>
              {isOfficial && (
                <Pressable
                  onPress={openDesk}
                  style={({ pressed }) => [styles.deskBtn, pressed && styles.rowPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11yOpenDesk')}
                  hitSlop={6}
                >
                  <Ionicons name="shield-checkmark" size={20} color="#6D28D9" />
                </Pressable>
              )}
            </View>
          </View>

          {/* Workspace selector — green-tinted pill */}
          <Pressable
            onPress={openSwitcher}
            style={({ pressed }) => [styles.workspaceChip, pressed && styles.rowPressed]}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySwitchWorkspace')}
          >
            <View style={styles.workspaceIcon}>
              <Ionicons name="people" size={18} color="#0F7A2E" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.workspaceName} numberOfLines={1}>
                {workspace?.name || activeWorkspace?.name || t('chooseChama')}
              </Text>
              <Text style={styles.workspaceSub} numberOfLines={1}>
                {[
                  workspace?.role || activeWorkspace?.role ? String(workspace?.role || activeWorkspace?.role).replace(/_/g, ' ') : t('roleMember'),
                  memberCount !== undefined ? `${memberCount} members` : null,
                ].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={16} color="#0F7A2E" />
          </Pressable>

          {/* Offline-queued actions — Pending/Sent strip, tap for detail */}
          <QueuedActionsBanner />

          {/* Pay-all-due banner — surfaces the overdue total with a one-tap
              batch payment before anything else on the page. */}
          {overdueAttention && !isReadOnly && (
            <View style={styles.payAllBanner}>
              <View style={styles.payAllIcon}>
                <Ionicons name="alert-circle" size={18} color="#9A4A0B" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.payAllTitle}>{t('payAllTitle')}</Text>
                <Text style={styles.payAllSub} numberOfLines={1}>
                  {overdueAttention.title}{overdueAttention.subtitle ? ` · ${overdueAttention.subtitle}` : ''}
                </Text>
              </View>
              <Pressable
                onPress={handleAttentionPay}
                style={({ pressed }) => [styles.payAllBtn, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
              >
                <Text style={styles.payAllBtnText}>{t('actionPay')}</Text>
              </Pressable>
            </View>
          )}

          {/* Wallet hero — dark green gradient card with overlapping stats tray.
              Burial chamas have no member wallet; they get the snapshot
              grid instead (their cover card sits above this section). */}
          {type === 'chama' && wallet.isLoading ? (
            <SkeletonCard />
          ) : type === 'chama' ? (
            <View>
              <Pressable
                style={({ pressed }) => [pressed && { opacity: 0.92 }]}
                onPress={() => go('/wallet')}
                accessibilityRole="button"
              >
                <LinearGradient
                  colors={['#0A3F22', '#0F7A2E']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.heroBanner}
                >
                  <View style={styles.heroCircle} />
                  <View style={styles.heroRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.heroLabel}>{t('walletBalance').toUpperCase()}</Text>
                      <Text style={styles.heroBalance} numberOfLines={1}>
                        <Text style={styles.heroCurrency}>KES </Text>
                        {fmtNum(walletBalanceValue)}
                      </Text>
                    </View>
                    <Pressable
                      style={styles.heroEye}
                      onPress={() => { walletActivity(); void toggleWalletVisibility(t('bioPromptWallet')); }}
                      accessibilityRole="button"
                      accessibilityLabel={balanceHidden ? t('walletShowBalance') : t('walletHideBalance')}
                      hitSlop={8}
                    >
                      <Ionicons name={balanceHidden ? 'eye-off-outline' : 'eye-outline'} size={18} color="#fff" />
                    </Pressable>
                  </View>
                </LinearGradient>
              </Pressable>

              {/* Overlapping stats tray */}
              <View style={styles.tray}>
                {wsHasModule('savings') && (
                  <Pressable style={styles.trayStat} onPress={() => go('/savings')} accessibilityRole="button">
                    <View style={[styles.trayIcon, { backgroundColor: '#E3F6E7' }]}>
                      <Ionicons name="wallet-outline" size={16} color="#0F7A2E" />
                    </View>
                    <View style={styles.trayText}>
                      <Text style={styles.trayLabel}>{t('savings')}</Text>
                      <Text style={styles.trayValue}>{fmtNum(savingsBalance)}</Text>
                    </View>
                  </Pressable>
                )}
                {wsHasModule('loans') && (
                  <Pressable style={styles.trayStat} onPress={() => go('/loans')} accessibilityRole="button">
                    <View style={[styles.trayIcon, { backgroundColor: '#FFF1E2' }]}>
                      <Ionicons name="calendar-outline" size={16} color="#B45309" />
                    </View>
                    <View style={styles.trayText}>
                      <Text style={styles.trayLabel}>{t('loanDue')}</Text>
                      <Text style={styles.trayValue}>{loanOutstanding > 0 ? fmtNum(loanOutstanding) : '—'}</Text>
                    </View>
                  </Pressable>
                )}
                <Pressable style={styles.trayStat} onPress={() => go('/contributions')} accessibilityRole="button">
                  <View style={[styles.trayIcon, { backgroundColor: '#E3F6E7' }]}>
                    <Ionicons name="bar-chart-outline" size={16} color="#0F7A2E" />
                  </View>
                  <View style={styles.trayText}>
                    <Text style={styles.trayLabel}>{t('contributed')}</Text>
                    <Text style={styles.trayValue}>{fmtNum(contributionTotal)}</Text>
                  </View>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <Text style={styles.sectionTitle}>{t('myFinances')}</Text>
              <View style={styles.snapshotGrid}>
                {wsHasModule('savings') && (
                  <Pressable style={styles.snapshotCard} onPress={() => go('/savings')}>
                    <Text style={styles.snapshotLabel}>{t('savings')}</Text>
                    <Text style={styles.snapshotValue}>{fmt(savingsBalance)}</Text>
                  </Pressable>
                )}
                {wsHasModule('loans') && (
                  <Pressable style={styles.snapshotCard} onPress={() => go('/(tabs)/money')}>
                    <Text style={styles.snapshotLabel}>{t('loanDue')}</Text>
                    <Text style={styles.snapshotValue}>{loanOutstanding > 0 ? fmt(loanOutstanding) : '—'}</Text>
                  </Pressable>
                )}
                <Pressable style={styles.snapshotCard} onPress={() => go('/contributions')}>
                  <Text style={styles.snapshotLabel}>{t('contributed')}</Text>
                  <Text style={styles.snapshotValue}>{fmt(contributionTotal)}</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Quick actions — icon tiles with labels below */}
          <View style={styles.quickRow}>
            {quickActions.map((action, idx) => (
              <Pressable
                key={action.key}
                style={({ pressed }) => [styles.quickBtn, pressed && styles.rowPressed]}
                onPress={() => go(action.route)}
                accessibilityRole="button"
              >
                <View style={[styles.quickTile, idx === 0 && styles.quickTileMain]}>
                  <Ionicons
                    name={action.icon as any}
                    size={24}
                    color={idx === 0 ? '#fff' : '#0F7A2E'}
                  />
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>{action.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Needs your attention — count badge + see all */}
          {attentionItems.length > 0 && (
            <View style={{ gap: 10 }}>
              <View style={styles.sectionHead}>
                <View style={styles.attentionHead}>
                  <Text style={styles.sectionTitle}>{t('needsAttention')}</Text>
                  <View style={styles.attentionCount}>
                    <Text style={styles.attentionCountText}>{attentionItems.length}</Text>
                  </View>
                </View>
                <Pressable onPress={() => go('/(tabs)/chat')} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.seeAll}>{t('seeAll')}</Text>
                </Pressable>
              </View>
              <View style={styles.attentionCard}>
                {attentionItems.map((item, idx) => {
                  const tone = TONE_STYLES[item.tone];
                  return (
                    <View key={item.id}>
                      <Pressable
                        style={({ pressed }) => [styles.attentionRow, pressed && styles.rowPressed]}
                        onPress={() => go(item.route)}
                        accessibilityRole="button"
                      >
                        <View style={[styles.attentionIcon, { backgroundColor: tone.bg }]}>
                          <Ionicons name={item.icon as any} size={20} color={tone.fg} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.attentionTitle}>{item.title}</Text>
                          {item.subtitle ? <Text style={styles.attentionSub}>{item.subtitle}</Text> : null}
                        </View>
                        {item.payable ? (
                          <Pressable
                            style={({ pressed }) => [styles.payPill, pressed && { opacity: 0.85 }]}
                            onPress={() => { void handleAttentionPay(); }}
                            accessibilityRole="button"
                            accessibilityLabel={t('actionPay')}
                          >
                            <Text style={styles.payPillText}>{t('actionPay')}</Text>
                          </Pressable>
                        ) : (
                          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                        )}
                      </Pressable>
                      {idx < attentionItems.length - 1 && <View style={styles.attentionDivider} />}
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Officials: pending approvals queue */}
          <NeedsYouCard onPress={openDesk} />

          {/* Burial cover — status, waiting days, arrears */}
          {isBurial && coverMeta && coverage && (
            <Pressable
              onPress={() => go('/chama/welfare-cover')}
              style={({ pressed }) => [styles.personalCard, pressed && styles.rowPressed]}
              accessibilityRole="button"
            >
              <View style={[styles.personalIcon, { backgroundColor: coverMeta.bg }]}>
                <Ionicons name={coverMeta.icon} size={20} color={coverMeta.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.personalTitle}>
                  {t('myCover')} · {t(coverMeta.key)}
                </Text>
                {coverSub ? <Text style={styles.personalSub} numberOfLines={1}>{coverSub}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          )}

          {/* Group pulse — members / next meeting / paid this month */}
          <Pressable
            style={({ pressed }) => [styles.pulseCard, pressed && styles.rowPressed]}
            onPress={() => go('/(tabs)/chama')}
            accessibilityRole="button"
          >
            <View style={styles.pulseCol}>
              <Text style={styles.pulseValue}>{memberCount ?? '—'}</Text>
              <Text style={styles.pulseLabel}>{t('members')}</Text>
            </View>
            <View style={[styles.pulseCol, styles.pulseDivider]}>
              <Text style={styles.pulseValue}>{nextMeetingDay}</Text>
              <Text style={styles.pulseLabel}>{t('nextMeeting')}</Text>
            </View>
            <View style={[styles.pulseCol, styles.pulseDivider]}>
              <Text style={styles.pulseValue}>{paidPct !== null ? `${paidPct}%` : '—'}</Text>
              <Text style={styles.pulseLabel}>{t('paidThisMonth')}</Text>
            </View>
          </Pressable>

          {/* Personal space — user-scoped money home */}
          <Pressable
            onPress={() => go('/personal')}
            style={({ pressed }) => [styles.personalCard, pressed && styles.rowPressed]}
            accessibilityRole="button"
          >
            <View style={styles.personalIcon}>
              <Ionicons name="wallet-outline" size={20} color="#0F7A2E" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.personalTitle}>{t('mePersonalSpace')}</Text>
              <Text style={styles.personalSub} numberOfLines={1}>
                {personalSummary.data
                  ? `${t('personalHomeMonthNet')}: ${fmt((personalSummary.data.recorded?.monthIncome || 0) - (personalSummary.data.recorded?.monthExpense || 0))}`
                  : t('mePersonalSpaceSub')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>

          {/* Error state */}
          {wallet.isError && !walletData && (
            <Pressable onPress={() => wallet.refetch()}>
              <Card style={styles.errorCard}>
                <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.errorTitle}>{t('loadError')}</Text>
                  <Text style={styles.errorHint}>{t('tapToRetry')}</Text>
                </View>
              </Card>
            </Pressable>
          )}
        </ScrollView>
      </Screen>

      {/* Assistant FAB — floats above the tab bar */}
      <Pressable
        onPress={() => go('/assistant')}
        style={[styles.fab, { bottom: insets.bottom + 92 }]}
        accessibilityRole="button"
        accessibilityLabel={t('a11yAssistant')}
      >
        <LinearGradient
          colors={['#6EE7A0', '#14A03A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.fabGradient}
        >
          <Ionicons name="sparkles" size={24} color="#fff" />
        </LinearGradient>
      </Pressable>

      <WorkspaceSwitcherSheet visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />

      {/* Direct-pay sheets for attention cards */}
      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => setPayRequest(null)}
      />
      <PayAllSheet
        requests={payAllRequests || []}
        onClose={() => setPayAllRequests(null)}
        onDone={() => setPayAllRequests(null)}
      />
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  root: { flex: 1 },
  screenFill: { flex: 1 },
  content: { gap: 14, paddingBottom: 28 },
  // Header — avatar left, greeting + name, actions right
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greeting: { color: c.muted, fontSize: 12, fontWeight: '600' },
  nameRow: { flexDirection: 'row', alignItems: 'flex-end' },
  name: { color: '#0A3F22', fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  nameUnderline: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: '#16A34A', marginLeft: 6, marginBottom: 4,
  },
  dateLine: { color: c.muted, fontSize: 11.5, marginTop: 3 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: c.white,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#0A3F22', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  deskBtn: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: '#EFE7FF',
    alignItems: 'center', justifyContent: 'center',
  },
  avatar: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#0F7A2A', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 19 },
  avatarImg: { width: 48, height: 48, borderRadius: 24 },
  // Workspace pill — light green tint per mockup
  workspaceChip: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: 'rgba(20,160,58,0.12)', borderRadius: 16,
    paddingVertical: 10, paddingHorizontal: 14,
  },
  workspaceIcon: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: c.white,
    alignItems: 'center', justifyContent: 'center',
  },
  workspaceName: { color: '#0B2A17', fontWeight: '700', fontSize: 14 },
  workspaceSub: { color: '#4F6B59', fontSize: 12, marginTop: 1, textTransform: 'capitalize' },
  payAllBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#FDEBD3', borderRadius: 18,
    paddingVertical: 12, paddingHorizontal: 14,
    borderWidth: 1, borderColor: '#F3D9B8',
  },
  payAllIcon: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: '#F5CFA8', alignItems: 'center', justifyContent: 'center',
  },
  payAllTitle: { color: '#9A4A0B', fontWeight: '800', fontSize: 14 },
  payAllSub: { color: '#9A4A0B', fontSize: 12, marginTop: 1, opacity: 0.85 },
  payAllBtn: {
    backgroundColor: '#0F7A2A', borderRadius: 999,
    paddingVertical: 9, paddingHorizontal: 16,
  },
  payAllBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  // Wallet hero — diagonal green gradient, stats tray overlaps bottom
  heroBanner: {
    borderRadius: 28,
    paddingTop: 20, paddingHorizontal: 20, paddingBottom: 64,
    overflow: 'hidden',
    shadowColor: '#0A3F22', shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 5,
  },
  heroCircle: {
    position: 'absolute', top: -80, right: -60,
    width: 240, height: 240, borderRadius: 120,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 1 },
  heroLabel: {
    color: '#B7DCC0', fontSize: 11, fontWeight: '700',
    letterSpacing: 1.4,
  },
  heroBalance: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: 0.3, marginTop: 3, fontVariant: ['tabular-nums'] },
  heroCurrency: { fontSize: 14, fontWeight: '600', color: '#B7DCC0' },
  heroEye: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  tray: {
    flexDirection: 'row', alignItems: 'stretch',
    backgroundColor: c.white, borderRadius: 22,
    marginTop: -44, marginHorizontal: 4,
    paddingVertical: 14, paddingHorizontal: 6,
    shadowColor: '#0A3F22', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6,
  },
  trayStat: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 6,
  },
  trayIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  trayText: { flex: 1, minWidth: 0 },
  trayLabel: {
    color: c.muted, fontSize: 10, fontWeight: '700',
    letterSpacing: 0.5, textTransform: 'uppercase',
  },
  trayValue: { color: '#0A3F22', fontSize: 13, fontWeight: '800', marginTop: 1, fontVariant: ['tabular-nums'] },
  // Non-chama snapshot cards
  snapshotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  snapshotCard: {
    flexGrow: 1, flexBasis: '47%',
    backgroundColor: c.white, borderRadius: 20,
    padding: 14, gap: 4, minHeight: 76,
    justifyContent: 'center',
    shadowColor: '#0A3F22', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  snapshotLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 0.6, textTransform: 'uppercase',
  },
  snapshotValue: { color: '#0A3F22', fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  // Quick actions — icon tile over label, first is solid
  quickRow: { flexDirection: 'row', gap: 8 },
  quickBtn: { flex: 1, alignItems: 'center', gap: 7 },
  quickTile: {
    width: 58, height: 58, borderRadius: 20,
    backgroundColor: c.white,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#0A3F22', shadowOpacity: 0.1, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  quickTileMain: { backgroundColor: '#0F7A2E', shadowOpacity: 0.18 },
  quickLabel: { color: '#0B2A17', fontSize: 12, fontWeight: '500' },
  // Section headers
  sectionHead: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
  },
  attentionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: '#0A3F22', fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  seeAll: { color: '#6D28D9', fontSize: 12, fontWeight: '700' },
  attentionCount: {
    backgroundColor: '#6D28D9', borderRadius: 10,
    paddingHorizontal: 9, paddingVertical: 1,
  },
  attentionCountText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  // Needs attention card
  attentionCard: {
    backgroundColor: c.white, borderRadius: 22, overflow: 'hidden',
    shadowColor: '#0A3F22', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  attentionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 13, paddingHorizontal: 14, minHeight: 64,
  },
  rowPressed: { backgroundColor: c.paper },
  attentionIcon: {
    width: 40, height: 40, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  attentionTitle: { color: '#0B2A17', fontSize: 14, fontWeight: '600' },
  attentionSub: { color: '#4F6B59', fontSize: 12, marginTop: 1 },
  payPill: {
    backgroundColor: '#0F7A2E', borderRadius: 999,
    paddingVertical: 8, paddingHorizontal: 16,
  },
  payPillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  attentionDivider: { height: 1, backgroundColor: '#EDF2EE', marginLeft: 66 },
  // Group pulse card — 3 stat columns
  pulseCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: c.white, borderRadius: 22,
    paddingVertical: 16, paddingHorizontal: 8,
    shadowColor: '#0A3F22', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  pulseCol: { flex: 1, alignItems: 'center', gap: 2 },
  pulseDivider: { borderLeftWidth: 1, borderLeftColor: '#EDF2EE' },
  pulseValue: { color: '#0A3F22', fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pulseLabel: { color: '#4F6B59', fontSize: 11.5 },
  // Personal space row
  personalCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 22,
    paddingVertical: 14, paddingHorizontal: 16,
    shadowColor: '#0A3F22', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  personalIcon: {
    width: 40, height: 40, borderRadius: 13,
    backgroundColor: '#E3F6E7',
    alignItems: 'center', justifyContent: 'center',
  },
  personalTitle: { color: '#0B2A17', fontWeight: '700', fontSize: 14 },
  personalSub: { color: '#4F6B59', fontSize: 12, marginTop: 2 },
  // Assistant FAB
  fab: {
    position: 'absolute', right: 20,
    width: 52, height: 52, borderRadius: 26,
    shadowColor: '#14A03A', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  fabGradient: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
  },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  errorTitle: { color: c.red, fontSize: 14, fontWeight: '700' },
  errorHint: { color: c.muted, fontSize: 13, marginTop: 2 },
}));
