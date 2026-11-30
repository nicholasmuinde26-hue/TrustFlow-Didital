import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { useMyObligations } from '../features/contributions/hooks';
import { useGroupFundDashboard } from '../features/groupFund/hooks';
import { useGroupFinanceSummary, useGroupExpenses } from '../features/groupExpenses/hooks';
import { useWorkspaceDashboard } from '../features/members/useWorkspaceDashboard';
import { useMyGroupInvitations } from '../features/groupInvitations/hooks';
import WorkspaceSwitcherSheet from './WorkspaceSwitcherSheet';
import { Card, colors, formatKes, Screen, themedSheet } from './ui';
import { SkeletonCard } from './Skeleton';
import { useI18n } from '../i18n/LanguageContext';
import { useWalletVisibility } from '../features/finance/walletVisibility';
import { ThemeTokens } from '../theme/tokens';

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

type AttentionItem = {
  id: string;
  icon: string;
  title: string;
  subtitle?: string;
  route: string;
};

// Group-native Home tab for contribution-group workspaces. Mirrors the
// chama Home layout (greeting / snapshot / attention / quick actions /
// group card / activity) but sources every figure from group endpoints —
// pledges, group expenses and contribution obligations — never the chama
// wallet, savings, loans or MGR surfaces.
export default function GroupHomeScreen() {
  const { user, workspace } = useAuth();
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();

  const [switcherOpen, setSwitcherOpen] = useState(false);

  const obligationsQuery = useMyObligations();
  const fundQuery = useGroupFundDashboard();
  const financeQuery = useGroupFinanceSummary();
  const expensesQuery = useGroupExpenses();
  const dashboardQuery = useWorkspaceDashboard();
  const invitesQuery = useMyGroupInvitations();

  const firstName = user?.name?.trim().split(/\s+/)[0] || t('friendFallback');
  const balanceHidden = !useWalletVisibility();
  const fmt = (n: number) => (balanceHidden ? '••••••' : formatKes(n));

  const obligations = useMemo(
    () => (Array.isArray(obligationsQuery.data) ? obligationsQuery.data : []),
    [obligationsQuery.data]
  );

  const duesOutstanding = useMemo(
    () =>
      obligations.reduce(
        (acc, o) => acc + Math.max(0, Number(o.expected_amount ?? 0) - Number(o.paid_amount ?? 0)),
        0
      ),
    [obligations]
  );
  const overdueCount = obligations.filter((o) => o.status === 'overdue').length;
  const nextDueDate = obligations
    .map((o) => o.due_date)
    .filter(Boolean)
    .sort()[0];

  const myPledge = fundQuery.data?.my_pledge;
  const finance = financeQuery.data;

  const memberCount = dashboardQuery.data?.stats?.memberCount;
  const nextMeeting = dashboardQuery.data?.upcoming?.[0];
  const groupRaised = Number(finance?.totalContributed ?? finance?.cashIn ?? 0);
  const groupSpent = Number(finance?.totalExpenses ?? finance?.cashOut ?? 0);

  const recentExpenses = useMemo(() => {
    const list = Array.isArray(expensesQuery.data) ? expensesQuery.data : [];
    return [...list]
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 3);
  }, [expensesQuery.data]);

  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    if (overdueCount > 0) {
      items.push({
        id: 'overdue',
        icon: 'alert-circle-outline',
        title: `${overdueCount} overdue contribution${overdueCount > 1 ? 's' : ''}`,
        subtitle: duesOutstanding > 0 ? fmt(duesOutstanding) : undefined,
        route: '/contributions',
      });
    } else if (obligations.length > 0) {
      items.push({
        id: 'due',
        icon: 'calendar-outline',
        title: `${obligations.length} contribution${obligations.length > 1 ? 's' : ''} due`,
        subtitle: nextDueDate ? `Next ${formatShortDate(nextDueDate)}` : undefined,
        route: '/contributions',
      });
    }

    const pledgeBalance = Number(myPledge?.balance ?? 0);
    if (myPledge && pledgeBalance > 0) {
      items.push({
        id: 'pledge',
        icon: 'flag-outline',
        title: t('groupPledgeDue'),
        subtitle: fmt(pledgeBalance),
        route: '/group-fund',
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
      });
    }

    return items.slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obligations, overdueCount, duesOutstanding, nextDueDate, myPledge, invitesQuery.data, t]);

  const quickActions = [
    { key: 'contribute', label: t('quickContribute'), icon: 'cash-outline', route: '/contribute' },
    { key: 'fund', label: t('groupFund'), icon: 'flag-outline', route: '/group-fund' },
    { key: 'members', label: t('members'), icon: 'people-outline', route: '/chama/members' },
    { key: 'meetings', label: t('meetings'), icon: 'calendar-outline', route: '/chama/meetings' },
  ];

  const openSwitcher = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setSwitcherOpen(true);
  };

  const go = async (route: string) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    router.push(route as any);
  };

  const isRefreshing =
    obligationsQuery.isRefetching ||
    fundQuery.isRefetching ||
    financeQuery.isRefetching ||
    dashboardQuery.isRefetching;

  const snapshotLoading = obligationsQuery.isLoading && fundQuery.isLoading && financeQuery.isLoading;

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
                await Promise.all([
                  obligationsQuery.refetch(),
                  fundQuery.refetch(),
                  financeQuery.refetch(),
                  expensesQuery.refetch(),
                  dashboardQuery.refetch(),
                ]);
              }}
              tintColor={colors.green}
            />
          }
        >
          {/* Header */}
          <View style={styles.top}>
            <View>
              <Text style={styles.greeting}>{timeGreeting()},</Text>
              <Text style={styles.name}>{firstName}</Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => go('/(tabs)/chat')}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel={t('a11yInbox')}
                hitSlop={8}
              >
                <Ionicons name="notifications-outline" size={20} color={colors.ink} />
              </Pressable>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{firstName.slice(0, 1).toUpperCase()}</Text>
              </View>
            </View>
          </View>

          {/* Workspace selector */}
          <Pressable
            onPress={openSwitcher}
            style={styles.workspaceLine}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySwitchWorkspace')}
          >
            <Text style={styles.workspaceName} numberOfLines={1}>
              {activeWorkspace?.name || workspace?.name || t('chooseChama')}
            </Text>
            <View style={styles.workspaceRight}>
              <Text style={styles.role}>{workspace?.role ? String(workspace.role).toUpperCase() : t('roleMember').toUpperCase()}</Text>
              <Ionicons name="chevron-down" size={14} color={colors.muted} style={{ marginLeft: 4 }} />
            </View>
          </Pressable>

          {/* 1. Group snapshot */}
          <Text style={styles.sectionLabel}>{t('myFinances')}</Text>
          {snapshotLoading ? (
            <SkeletonCard />
          ) : (
            <View style={styles.snapshotGrid}>
              <Pressable style={styles.snapshotCard} onPress={() => go('/contributions')}>
                <Text style={styles.snapshotLabel}>{t('groupMyDues')}</Text>
                <Text style={styles.snapshotValue}>{duesOutstanding > 0 ? fmt(duesOutstanding) : '—'}</Text>
              </Pressable>
              <Pressable style={styles.snapshotCard} onPress={() => go('/group-fund')}>
                <Text style={styles.snapshotLabel}>{t('groupMyPledge')}</Text>
                <Text style={styles.snapshotValue}>
                  {myPledge ? fmt(Number(myPledge.pledged_amount ?? 0)) : '—'}
                </Text>
              </Pressable>
              <Pressable style={styles.snapshotCard} onPress={() => go('/group-updates')}>
                <Text style={styles.snapshotLabel}>{t('groupRaised')}</Text>
                <Text style={styles.snapshotValue}>{groupRaised > 0 ? fmt(groupRaised) : '—'}</Text>
              </Pressable>
              <Pressable style={styles.snapshotCard} onPress={() => go('/group-updates')}>
                <Text style={styles.snapshotLabel}>{t('groupSpent')}</Text>
                <Text style={styles.snapshotValue}>{groupSpent > 0 ? fmt(groupSpent) : '—'}</Text>
              </Pressable>
            </View>
          )}

          {/* 2. What needs attention */}
          {attentionItems.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.sectionLabel}>{t('needsAttention')}</Text>
              <Card style={styles.attentionCard}>
                {attentionItems.map((item, idx) => (
                  <View key={item.id}>
                    <Pressable
                      style={({ pressed }) => [styles.attentionRow, pressed && styles.rowPressed]}
                      onPress={() => go(item.route)}
                      accessibilityRole="button"
                    >
                      <View style={styles.attentionIcon}>
                        <Ionicons name={item.icon as any} size={16} color={colors.orange} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.attentionTitle}>{item.title}</Text>
                        {item.subtitle ? <Text style={styles.attentionSub}>{item.subtitle}</Text> : null}
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                    </Pressable>
                    {idx < attentionItems.length - 1 && <View style={styles.attentionDivider} />}
                  </View>
                ))}
              </Card>
            </View>
          )}

          {/* 3. Quick actions */}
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

          {/* 4. My Group */}
          <Pressable
            style={({ pressed }) => [styles.groupCard, pressed && styles.rowPressed]}
            onPress={() => go('/(tabs)/chama')}
            accessibilityRole="button"
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.groupLabel}>{t('myGroup')}</Text>
              <Text style={styles.groupName} numberOfLines={1}>
                {activeWorkspace?.name || workspace?.name || 'Your group'}
              </Text>
              <Text style={styles.groupMeta} numberOfLines={1}>
                {[
                  memberCount !== undefined ? `${memberCount} ${t('members').toLowerCase()}` : null,
                  nextMeeting ? `${t('nextMeeting')} ${formatShortDate(nextMeeting.startsAt || nextMeeting.title)}` : null,
                  groupRaised > 0 ? `${fmt(groupRaised)} ${t('groupRaisedLower')}` : null,
                ].filter(Boolean).join(' · ') || t('openGroupWorkspace')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>

          {/* 5. Recent group spending */}
          {recentExpenses.length > 0 && (
            <View style={{ gap: 10 }}>
              <Text style={styles.sectionLabel}>{t('recentActivity')}</Text>
              {recentExpenses.map((expense: any) => (
                <Card key={expense._id || expense.id}>
                  <View style={styles.activityRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.activityTitle} numberOfLines={1}>
                        {expense.title || expense.description || t('groupExpenseFallback')}
                      </Text>
                      <Text style={styles.activityDate}>
                        {expense.createdAt
                          ? new Date(expense.createdAt).toLocaleDateString('en-KE')
                          : ''}
                        {expense.category ? ` · ${expense.category}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.activityAmount}>{fmt(Number(expense.amount ?? 0))}</Text>
                  </View>
                </Card>
              ))}
            </View>
          )}
        </ScrollView>
      </Screen>

      <WorkspaceSwitcherSheet visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 28 },
  top: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: -6,
  },
  greeting: { color: c.muted, fontSize: 15 },
  name: { color: c.ink, fontSize: 26, fontWeight: '900', marginTop: 3 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: c.white,
    borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
  avatar: {
    width: 46, height: 46, borderRadius: 16,
    backgroundColor: '#d8eee2', alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: c.green, fontWeight: '900', fontSize: 18 },
  workspaceLine: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
  },
  workspaceName: { color: c.ink, fontWeight: '800', fontSize: 15, flex: 1 },
  workspaceRight: { flexDirection: 'row', alignItems: 'center' },
  role: {
    fontSize: 11, color: c.green, fontWeight: '800',
    backgroundColor: c.mint, borderRadius: 100, overflow: 'hidden',
    paddingVertical: 5, paddingHorizontal: 10, letterSpacing: 0.5,
  },
  sectionLabel: { color: c.muted, fontSize: 12, letterSpacing: 1, fontWeight: '800' },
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
  attentionCard: { paddingVertical: 4, paddingHorizontal: 0, overflow: 'hidden' },
  attentionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 16, minHeight: 52,
  },
  rowPressed: { backgroundColor: c.paper },
  attentionIcon: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: `${c.orange}18`,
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
    paddingVertical: 14, paddingHorizontal: 4,
  },
  quickIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  quickLabel: { color: c.ink, fontSize: 12, fontWeight: '800' },
  groupCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    padding: 16,
  },
  groupLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 1, marginBottom: 3,
  },
  groupName: { color: c.ink, fontSize: 16, fontWeight: '900' },
  groupMeta: { color: c.muted, fontSize: 12, marginTop: 3 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  activityTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  activityDate: { color: c.muted, fontSize: 12, marginTop: 3 },
  activityAmount: { color: c.green, fontSize: 15, fontWeight: '900' },
}));
