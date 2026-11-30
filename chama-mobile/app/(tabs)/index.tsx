import React, { useMemo, useState } from 'react';
import {
  Image, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../../src/api/client';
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
import { useI18n } from '../../src/i18n/LanguageContext';
import { toggleWalletVisibility, useWalletVisibility, walletActivity } from '../../src/features/finance/walletVisibility';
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

type AttentionItem = {
  id: string;
  icon: string;
  title: string;
  subtitle?: string;
  route: string;
  tone: AttentionTone;
};

const TONE_STYLES: Record<AttentionTone, { bg: string; fg: string }> = {
  danger: { bg: '#fee2e2', fg: '#dc2626' },
  warn: { bg: '#fef3c7', fg: '#d97706' },
  info: { bg: '#dbeafe', fg: '#2563eb' },
};

export default function HomeScreen() {
  const { user, workspace } = useAuth();
  const { t } = useI18n();
  const { isOfficial } = useMobileNav();
  const { hasModule: wsHasModule, type, activeWorkspace } = useWorkspace();
  const isChamaBacked = ['chama', 'burial-chama'].includes(type);

  const [switcherOpen, setSwitcherOpen] = useState(false);

  const wallet = useWallet();
  const obligationsQuery = useMyObligations();
  const mgrQuery = useMgrOverview();
  const dashboardQuery = useWorkspaceDashboard();
  const invitesQuery = useMyGroupInvitations();

  const workspaceId = activeWorkspace?._id || activeWorkspace?.id || workspace?._id || workspace?.id;

  const walletData = wallet.data;
  const firstName = user?.name?.trim().split(/\s+/)[0] || t('friendFallback');

  const contributionTotal = Number(
    walletData?.contributions?.my_total_contributions ?? walletData?.contributions?.total ?? 0
  );
  const recent = walletData?.contributions?.my_recent_activity ?? [];
  const savingsBalance = Number(walletData?.savings?.total_balance || 0);
  const loanOutstanding = Number(walletData?.loan?.outstanding_total ?? 0);
  const pendingWithdrawal = Number(walletData?.withdrawals?.total_pending ?? 0);
  const balanceHidden = !useWalletVisibility();
  const fmt = (n: number) => (balanceHidden ? '••••••' : formatKes(n));

  // Inbox badge on the header — cheap unread-only fetch, refreshed on focus
  // cadence so the count stays honest without polling aggressively.
  const unreadQuery = useQuery({
    // Nested under ['notifications'] so read actions that invalidate the
    // prefix refresh this badge instantly too.
    queryKey: ['notifications', 'unread-count', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get('/notifications/unread', { params: { workspaceId, limit: 50 } }));
      const arr = Array.isArray(res) ? res : Array.isArray(res?.notifications) ? res.notifications : Array.isArray(res?.data) ? res.data : [];
      return arr.length;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const unreadNotifs = unreadQuery.data ?? 0;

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

    return items.slice(0, 3);
  }, [obligationsQuery.data, mgrQuery.data, loanOutstanding, pendingWithdrawal, invitesQuery.data, balanceHidden, t]);

  const memberCount = dashboardQuery.data?.stats?.memberCount;
  const nextMeeting = dashboardQuery.data?.upcoming?.[0];
  const groupTotal = Number(dashboardQuery.data?.stats?.totalContributed || 0);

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
    <>
      <Screen padBottom={false}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={async () => {
                await Promise.all([wallet.refetch(), obligationsQuery.refetch(), dashboardQuery.refetch(), mgrQuery.refetch(), unreadQuery.refetch()]);
              }}
              tintColor={colors.green}
            />
          }
        >
          {/* Header */}
          <View style={styles.top}>
            <View style={{ flex: 1 }}>
              <Text style={styles.greeting}>{timeGreeting()},</Text>
              <Text style={styles.name}>{firstName}</Text>
              <Text style={styles.dateLine}>{formatToday()}</Text>
            </View>
            <View style={styles.headerActions}>
              {isOfficial && (
                <Pressable
                  onPress={openDesk}
                  style={styles.shieldBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11yOpenDesk')}
                  hitSlop={8}
                >
                  <Ionicons name="shield-checkmark" size={20} color="#7c3aed" />
                </Pressable>
              )}
              <Pressable
                onPress={() => go('/(tabs)/chat')}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel={t('a11yInbox')}
                hitSlop={8}
              >
                <Ionicons name="notifications-outline" size={20} color={colors.ink} />
                {unreadNotifs > 0 && (
                  <View style={styles.inboxBadge}>
                    <Text style={styles.inboxBadgeText}>{unreadNotifs > 9 ? '9+' : unreadNotifs}</Text>
                  </View>
                )}
              </Pressable>
              <View style={styles.avatar}>
                {user?.avatar_url ? (
                  <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarText}>{firstName.slice(0, 1).toUpperCase()}</Text>
                )}
              </View>
            </View>
          </View>

          {/* Workspace selector */}
          <Pressable
            onPress={openSwitcher}
            style={({ pressed }) => [styles.workspaceChip, pressed && styles.rowPressed]}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySwitchWorkspace')}
          >
            <View style={styles.workspaceIcon}>
              <Ionicons name="people" size={16} color={colors.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.workspaceName} numberOfLines={1}>
                {workspace?.name || t('chooseChama')}
              </Text>
              <Text style={styles.workspaceSub} numberOfLines={1}>
                {workspace?.role ? String(workspace.role).replace(/_/g, ' ') : t('roleMember')}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={16} color={colors.muted} />
          </Pressable>

          {/* Officials: pending queue */}
          <NeedsYouCard onPress={openDesk} />

          {/* 1. Money snapshot — glanceable summary; payments & full
              wallet management live on the Money tab / Wallet screen. */}
          {wallet.isLoading ? (
            <SkeletonCard />
          ) : isChamaBacked ? (
            <Pressable
              style={({ pressed }) => [styles.moneyCard, pressed && styles.rowPressed]}
              onPress={() => go('/wallet')}
              accessibilityRole="button"
            >
              <View style={styles.moneyTop}>
                <View style={styles.moneyIcon}>
                  <Ionicons name="wallet" size={18} color={colors.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.moneyLabel}>{t('wallet')}</Text>
                  <Text style={styles.moneyBalance} numberOfLines={1}>
                    {fmt(walletBalanceValue)}
                  </Text>
                </View>
                <Pressable
                  style={styles.moneyEye}
                  onPress={() => { walletActivity(); void toggleWalletVisibility(t('bioPromptWallet')); }}
                  accessibilityRole="button"
                  accessibilityLabel={balanceHidden ? t('walletShowBalance') : t('walletHideBalance')}
                  hitSlop={8}
                >
                  <Ionicons name={balanceHidden ? 'eye-off-outline' : 'eye-outline'} size={17} color={colors.muted} />
                </Pressable>
                <Ionicons name="chevron-forward" size={16} color={colors.muted} />
              </View>
              <View style={styles.moneyStats}>
                {wsHasModule('savings') && (
                  <Pressable style={styles.moneyStat} onPress={() => go('/savings')} accessibilityRole="button">
                    <Text style={styles.moneyStatLabel}>{t('savings')}</Text>
                    <Text style={styles.moneyStatValue}>{fmt(savingsBalance)}</Text>
                  </Pressable>
                )}
                {wsHasModule('loans') && (
                  <Pressable style={styles.moneyStat} onPress={() => go('/loans')} accessibilityRole="button">
                    <Text style={styles.moneyStatLabel}>{t('loanDue')}</Text>
                    <Text style={styles.moneyStatValue}>{loanOutstanding > 0 ? fmt(loanOutstanding) : '—'}</Text>
                  </Pressable>
                )}
                <Pressable style={styles.moneyStat} onPress={() => go('/contributions')} accessibilityRole="button">
                  <Text style={styles.moneyStatLabel}>{t('contributed')}</Text>
                  <Text style={styles.moneyStatValue}>{fmt(contributionTotal)}</Text>
                </Pressable>
              </View>
            </Pressable>
          ) : (
            <View style={{ gap: 10 }}>
              <Text style={styles.sectionLabel}>{t('myFinances')}</Text>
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

          {/* Loan due — compact strip when the loans module is on */}
          {isChamaBacked && wsHasModule('loans') && (
            <Pressable
              style={({ pressed }) => [styles.loanStrip, pressed && styles.rowPressed]}
              onPress={() => go('/loans')}
              accessibilityRole="button"
            >
              <View style={styles.loanStripIcon}>
                <Ionicons name="hand-left-outline" size={16} color={colors.orange} />
              </View>
              <Text style={styles.loanStripLabel}>{t('loanDue')}</Text>
              <Text style={styles.loanStripValue}>
                {loanOutstanding > 0 ? fmt(loanOutstanding) : '—'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          )}

          {/* 2. What needs attention */}
          {attentionItems.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.sectionLabel}>{t('needsAttention')}</Text>
              <Card style={styles.attentionCard}>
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
                          <Ionicons name={item.icon as any} size={16} color={tone.fg} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.attentionTitle}>{item.title}</Text>
                          {item.subtitle ? <Text style={styles.attentionSub}>{item.subtitle}</Text> : null}
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                      </Pressable>
                      {idx < attentionItems.length - 1 && <View style={styles.attentionDivider} />}
                    </View>
                  );
                })}
              </Card>
            </View>
          )}

          {/* 3. Quick actions */}
          <View style={{ gap: 10 }}>
            <Text style={styles.sectionLabel}>{t('quickActions')}</Text>
            <View style={styles.quickRow}>
              {quickActions.map((action) => (
                <Pressable
                  key={action.key}
                  style={({ pressed }) => [styles.quickBtn, pressed && styles.rowPressed]}
                  onPress={() => go(action.route)}
                  accessibilityRole="button"
                >
                  <View style={styles.quickIcon}>
                    <Ionicons name={action.icon as any} size={20} color={colors.green} />
                  </View>
                  <Text style={styles.quickLabel} numberOfLines={1}>{action.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* 4. My Chama */}
          <Pressable
            style={({ pressed }) => [styles.chamaCard, pressed && styles.rowPressed]}
            onPress={() => go('/(tabs)/chama')}
            accessibilityRole="button"
          >
            <View style={styles.chamaIcon}>
              <Ionicons name="people" size={20} color={colors.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.chamaLabel}>{t('myChama')}</Text>
              <Text style={styles.chamaName} numberOfLines={1}>
                {workspace?.name || 'Your group'}
              </Text>
              <Text style={styles.chamaMeta} numberOfLines={1}>
                {[
                  memberCount !== undefined ? `${memberCount} members` : null,
                  nextMeeting ? `Next meeting ${formatShortDate(nextMeeting.startsAt || nextMeeting.title)}` : null,
                  groupTotal > 0 ? `${formatKes(groupTotal)} contributed` : null,
                ].filter(Boolean).join(' · ') || 'Open group workspace'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>

          {/* 5. Recent activity */}
          {recent.length > 0 && (
            <View style={{ gap: 10 }}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionLabel}>{t('recentActivity')}</Text>
                <Pressable onPress={() => go('/contributions')} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.seeAll}>{t('seeAll')}</Text>
                </Pressable>
              </View>
              <Card style={styles.activityCard}>
                {recent.slice(0, 3).map((item: any, index: number) => (
                  <View key={item._id || item.id || index}>
                    <View style={styles.activityRow}>
                      <View style={styles.activityIcon}>
                        <Ionicons name="arrow-down-circle-outline" size={17} color={colors.positive} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.activityTitle} numberOfLines={1}>
                          {item.description || item.plan_name || 'Contribution'}
                        </Text>
                        <Text style={styles.activityDate}>
                          {item.createdAt
                            ? new Date(item.createdAt).toLocaleDateString('en-KE')
                            : 'Recorded'}
                        </Text>
                      </View>
                      <Text style={styles.activityAmount}>{fmt(item.amount)}</Text>
                    </View>
                    {index < Math.min(recent.length, 3) - 1 && <View style={styles.attentionDivider} />}
                  </View>
                ))}
              </Card>
            </View>
          )}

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

      <WorkspaceSwitcherSheet visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 18, paddingBottom: 28 },
  top: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  greeting: { color: c.muted, fontSize: 15, fontWeight: '600' },
  name: { color: c.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.5, marginTop: 2 },
  dateLine: { color: c.muted, fontSize: 13, marginTop: 4 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4 },
  shieldBtn: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: '#f5f0ff',
    alignItems: 'center', justifyContent: 'center',
  },
  iconBtn: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: c.white,
    borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
  inboxBadge: {
    position: 'absolute', top: -5, right: -5,
    minWidth: 18, height: 18, borderRadius: 9,
    backgroundColor: c.red, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4, borderWidth: 2, borderColor: c.paper,
  },
  inboxBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  avatar: {
    width: 46, height: 46, borderRadius: 16,
    backgroundColor: c.mint, borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: c.green, fontWeight: '900', fontSize: 18 },
  avatarImg: { width: 46, height: 46, borderRadius: 16 },
  workspaceChip: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    paddingVertical: 10, paddingHorizontal: 14,
  },
  workspaceIcon: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  workspaceName: { color: c.ink, fontWeight: '800', fontSize: 15 },
  workspaceSub: { color: c.muted, fontSize: 12, marginTop: 1, textTransform: 'capitalize' },
  sectionHead: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: { color: c.muted, fontSize: 12, letterSpacing: 1, fontWeight: '800' },
  seeAll: { color: c.green, fontSize: 13, fontWeight: '800' },
  moneyCard: {
    backgroundColor: c.white, borderRadius: 20,
    borderWidth: 1, borderColor: c.line,
    padding: 16, gap: 14,
  },
  moneyTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  moneyIcon: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  moneyLabel: {
    color: c.muted, fontSize: 11, fontWeight: '800',
    letterSpacing: 0.8, textTransform: 'uppercase',
  },
  moneyBalance: { color: c.ink, fontSize: 24, fontWeight: '900', letterSpacing: -0.5, marginTop: 2 },
  moneyEye: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: c.paper,
    alignItems: 'center', justifyContent: 'center',
  },
  moneyStats: {
    flexDirection: 'row',
    borderTopWidth: 1, borderTopColor: c.line,
    paddingTop: 12, gap: 8,
  },
  moneyStat: { flex: 1, gap: 2 },
  moneyStatLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 0.5, textTransform: 'uppercase',
  },
  moneyStatValue: { color: c.ink, fontSize: 14, fontWeight: '900' },
  snapshotGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 10,
  },
  snapshotCard: {
    flexGrow: 1, flexBasis: '47%',
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    padding: 14, gap: 4, minHeight: 76,
    justifyContent: 'center',
  },
  snapshotLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 0.6, textTransform: 'uppercase',
  },
  snapshotValue: { color: c.ink, fontSize: 16, fontWeight: '900' },
  loanStrip: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    paddingVertical: 12, paddingHorizontal: 14,
  },
  loanStripIcon: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: `${c.orange}18`,
    alignItems: 'center', justifyContent: 'center',
  },
  loanStripLabel: { color: c.ink, fontSize: 14, fontWeight: '800', flex: 1 },
  loanStripValue: { color: c.ink, fontSize: 14, fontWeight: '900' },
  attentionCard: { paddingVertical: 4, paddingHorizontal: 0, overflow: 'hidden' },
  attentionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 16, minHeight: 52,
  },
  rowPressed: { backgroundColor: c.paper },
  attentionIcon: {
    width: 34, height: 34, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  attentionTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  attentionSub: { color: c.muted, fontSize: 12, marginTop: 1 },
  attentionDivider: { height: 1, backgroundColor: c.line, marginLeft: 62 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickBtn: {
    flex: 1, alignItems: 'center', gap: 8,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    paddingVertical: 14,
  },
  quickIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  quickLabel: { color: c.ink, fontSize: 12, fontWeight: '800' },
  chamaCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    padding: 16,
  },
  chamaIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  chamaLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 1, marginBottom: 3,
  },
  chamaName: { color: c.ink, fontSize: 16, fontWeight: '900' },
  chamaMeta: { color: c.muted, fontSize: 12, marginTop: 3 },
  activityCard: { paddingVertical: 4, paddingHorizontal: 0, overflow: 'hidden' },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  activityIcon: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  activityTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  activityDate: { color: c.muted, fontSize: 12, marginTop: 1 },
  activityAmount: { color: c.ink, fontWeight: '800' },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  errorTitle: { color: c.red, fontSize: 14, fontWeight: '700' },
  errorHint: { color: c.muted, fontSize: 13, marginTop: 2 },
}));
