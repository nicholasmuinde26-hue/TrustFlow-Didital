import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { router, usePreventRemove } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useLeadershipSession } from '../../src/features/leadership/session';
import { useMembers } from '../../src/features/members/hooks';
import { leadershipApi } from '../../src/features/leadership/api';
import { useWorkspaceDashboard } from '../../src/features/members/useWorkspaceDashboard';
import { appConfirm } from '../../src/components/DialogHost';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

type DeskGroup = 'money' | 'people' | 'group';
type DeskTab = 'home' | DeskGroup;

type Section = {
  key: string;
  titleKey: I18nKey;
  subKey?: I18nKey;
  icon: string;
  route?: string;          // native leadership sub-screen
  existing?: string;       // existing app route
  webPath?: string;        // web fallback
  financeOnly?: boolean;
  onlyRoles?: string[];    // tile only visible to these roles
  group?: DeskGroup;       // which bottom-nav tab owns this tile
  badge?: number;
};

const FINANCE_ROLES = ['chairperson', 'treasurer', 'auditor'];

const TABS: { key: DeskTab; icon: string; labelKey: I18nKey }[] = [
  { key: 'home', icon: 'home-outline', labelKey: 'deskTabHome' },
  { key: 'money', icon: 'cash-outline', labelKey: 'deskTabMoney' },
  { key: 'people', icon: 'people-outline', labelKey: 'deskTabPeople' },
  { key: 'group', icon: 'albums-outline', labelKey: 'deskTabGroup' },
];

export default function LeadershipHomeScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { workspace } = useAuth();
  const { activeWorkspace, role } = useWorkspace();
  const session = useLeadershipSession();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const [tab, setTab] = useState<DeskTab>('home');

  const canSeeFinance = FINANCE_ROLES.includes(role);
  const webBase = `https://app.chamamanager.co.ke/workspace/${workspaceId}`;

  const membersQuery = useMembers();
  const dashboardQuery = useWorkspaceDashboard();

  const countsQuery = useQuery({
    queryKey: ['leadership-counts', workspaceId],
    enabled: Boolean(workspaceId) && session.isAuthenticated,
    queryFn: async () =>
      unwrap<any>(await api.get(`/chamas/${workspaceId}/leadership/pending-counts`)),
    staleTime: 60_000,
  });

  const disputesQuery = useQuery({
    queryKey: ['leadership-open-disputes', workspaceId],
    enabled: Boolean(workspaceId) && session.isAuthenticated && canSeeFinance,
    queryFn: async () => {
      try {
        const res = unwrap<any>(await api.get(`/workspaces/${workspaceId}/disputes`, { params: { status: 'open' } }));
        const list = res?.disputes || res?.data?.disputes || (Array.isArray(res) ? res : []);
        return Array.isArray(list) ? list.length : 0;
      } catch { return 0; }
    },
    staleTime: 60_000,
  });

  const counts = countsQuery.data || {};
  const members = Array.isArray(membersQuery.data) ? membersQuery.data : [];
  const openDisputes = disputesQuery.data ?? 0;

  const canReviewKyc = ['chairperson', 'treasurer'].includes((role || '').toLowerCase());
  const kycQuery = useQuery({
    queryKey: ['leadership-command-center', workspaceId],
    enabled: Boolean(workspaceId) && session.isAuthenticated && canReviewKyc,
    queryFn: () => leadershipApi.getCommandCenter(workspaceId!),
    staleTime: 60_000,
  });
  const pendingKycCount = Array.isArray(kycQuery.data?.pendingKyc) ? kycQuery.data.pendingKyc.length : 0;

  // Leaving the desk (hardware back / iOS swipe on this screen) asks for
  // confirmation first — a leader shouldn't lose the PIN session to an
  // accidental edge-swipe. Confirming flips exitConfirmed, which disarms
  // the guard; the pending action is then replayed by the effect below.
  const [exitConfirmed, setExitConfirmed] = useState(false);
  const pendingExit = useRef<(() => void) | null>(null);
  usePreventRemove(!exitConfirmed, ({ repeat }) => {
    pendingExit.current = repeat;
    void (async () => {
      const ok = await appConfirm(
        t('leaveDeskTitle'),
        t('leaveDeskMsg'),
        { confirmText: t('leaveDeskConfirm'), danger: true }
      );
      if (ok) setExitConfirmed(true);
    })();
  });
  useEffect(() => {
    if (exitConfirmed) pendingExit.current?.();
  }, [exitConfirmed]);

  const allSections: Section[] = [
    {
      key: 'approvals', titleKey: 'deskApprovals', icon: 'checkmark-done-outline',
      route: '/leadership/approvals',
    },
    {
      key: 'contributions', titleKey: 'contribPlans', icon: 'cash-outline',
      route: '/leadership/contributions', financeOnly: true, group: 'money',
    },
    {
      key: 'report', titleKey: 'obligationsReport', subKey: 'obligationsReportSub', icon: 'document-text-outline',
      route: '/leadership/report', financeOnly: true, group: 'money',
    },
    {
      key: 'books', titleKey: 'booksReports', subKey: 'booksReportsDesc', icon: 'library-outline',
      route: '/leadership/reports', financeOnly: true, group: 'money',
    },
    {
      key: 'disputes', titleKey: 'chargeDisputes', icon: 'flag-outline',
      route: '/leadership/disputes', financeOnly: true, group: 'money', badge: openDisputes,
    },
    {
      key: 'fines', titleKey: 'finesSection', icon: 'alert-circle-outline',
      route: '/leadership/fines', financeOnly: true, group: 'money',
    },
    {
      key: 'treasury', titleKey: 'treasuryOverview', icon: 'wallet-outline',
      route: '/leadership/treasury', financeOnly: true, group: 'money',
    },
    {
      key: 'loans', titleKey: 'memberLoanBook', icon: 'cash-outline',
      route: '/leadership/loans', financeOnly: true, group: 'money',
    },
    {
      key: 'externalFunding', titleKey: 'externalFundingTitle', subKey: 'externalFundingDeskSub', icon: 'business-outline',
      route: '/external-loans', financeOnly: true, onlyRoles: ['treasurer', 'chairperson'], group: 'money',
    },
    {
      key: 'members', titleKey: 'memberDirectory', icon: 'people-outline',
      route: '/leadership/members', group: 'people',
    },
    {
      key: 'kyc', titleKey: 'kycReviews', icon: 'id-card-outline',
      route: '/leadership/kyc', group: 'people', badge: pendingKycCount,
      onlyRoles: ['chairperson', 'treasurer'],
    },
    {
      key: 'meetings', titleKey: 'meetingsAttendance', icon: 'calendar-outline',
      existing: '/chama/meetings', group: 'people',
    },
    {
      key: 'polls', titleKey: 'pollsVoting', icon: 'bar-chart-outline',
      existing: '/chama/polls', group: 'people',
    },
    {
      key: 'burial', titleKey: 'burialCases', icon: 'heart-outline',
      existing: '/chama/burial-cases', group: 'group',
    },
    {
      key: 'assets', titleKey: 'groupAssets', icon: 'cube-outline',
      existing: '/chama/assets', group: 'group',
    },
    {
      key: 'trust', titleKey: 'trustAccountability', icon: 'shield-checkmark-outline',
      existing: '/chama/trust-score', group: 'group',
    },
    {
      key: 'settings', titleKey: 'govSettings', icon: 'settings-outline',
      existing: '/group-settings', group: 'group',
    },
  ];
  const sections = allSections.filter(
    (s) => (!s.financeOnly || canSeeFinance) && (!s.onlyRoles || s.onlyRoles.includes((role || '').toLowerCase()))
  );

  const tabSections = tab === 'home' ? [] : sections.filter((s) => s.group === tab);
  const approvalsSection = sections.find((s) => s.key === 'approvals');
  const pendingTotal =
    (counts.join_requests ?? 0) + (counts.withdrawals ?? 0) + (counts.loans ?? 0) + (counts.exits ?? 0);

  const openSection = (s: Section) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    const target = s.route || s.existing;
    if (target) router.push(target as any);
    else if (s.webPath) {
      void Linking.openURL(`${webBase}${s.webPath}`);
    }
  };

  const lockAndClose = async () => {
    const ok = await appConfirm(
      t('leaveDeskTitle'),
      t('leaveDeskLockMsg'),
      { confirmText: t('leaveDeskLock'), danger: true }
    );
    if (!ok) return;
    setExitConfirmed(true);
    session.lock();
    router.back();
  };

  const pickTab = (key: DeskTab) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setTab(key);
  };

  const refreshing = countsQuery.isRefetching || dashboardQuery.isRefetching;
  const onRefresh = () => { countsQuery.refetch(); dashboardQuery.refetch(); };

  const renderTile = (s: Section) => (
    <Pressable key={s.key} style={styles.tile} onPress={() => openSection(s)}>
      <View style={styles.tileIcon}>
        <Ionicons name={s.icon as any} size={20} color="#7c3aed" />
        {!!s.badge && s.badge > 0 && (
          <View style={styles.badgeDot}>
            <Text style={styles.badgeText}>{s.badge > 99 ? '99+' : s.badge}</Text>
          </View>
        )}
      </View>
      <Text style={styles.tileTitle} numberOfLines={1}>{t(s.titleKey)}</Text>
      {s.subKey ? <Text style={styles.tileSub} numberOfLines={1}>{t(s.subKey)}</Text> : null}
    </Pressable>
  );

  return (
    <Screen padBottom={false}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="shield-checkmark" size={22} color="#7c3aed" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{t('leadershipDesk')}</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {t('roleLabel', { role })} · {activeWorkspace?.name || workspace?.name || t('chamaFallback')}
            </Text>
          </View>
        </View>
        <Pressable onPress={lockAndClose} hitSlop={12} style={styles.closeBtn} accessibilityLabel={t('lockCloseA11y')}>
          <Ionicons name="lock-closed-outline" size={20} color={colors.ink} />
        </Pressable>
      </View>

      <View style={{ flex: 1 }}>
        {tab === 'home' ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.green} />
            }
          >
            <Card style={styles.heroCard}>
              <Text style={styles.heroLabel}>{t('managementWorkspace')}</Text>
              <Text style={styles.heroTitle}>{activeWorkspace?.name || workspace?.name || t('chamaFallback')}</Text>
              <Text style={styles.heroSub}>{t('pinSessionActive')}</Text>
            </Card>

            {/* Approvals quick-entry */}
            {approvalsSection && (
              <Pressable style={styles.attentionCard} onPress={() => openSection(approvalsSection)}>
                <View style={styles.attentionIcon}>
                  <Ionicons name="checkmark-done" size={22} color="#7c3aed" />
                  {pendingTotal > 0 && (
                    <View style={styles.attentionBadge}>
                      <Text style={styles.attentionBadgeText}>{pendingTotal > 99 ? '99+' : pendingTotal}</Text>
                    </View>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.attentionTitle}>{t('pendingAttention')}</Text>
                  <Text style={styles.attentionSub}>
                    {pendingTotal > 0
                      ? t('pendingAttentionSub', { count: pendingTotal })
                      : t('allCaughtUp')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            )}

            <Text style={styles.sectionLabel}>{t('groupSnapshot')}</Text>
            <Card>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>{t('kvMembers')}</Text>
                <Text style={styles.kvValue}>{dashboardQuery.data?.stats?.memberCount ?? members.length}</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>{t('totalContributedLabel')}</Text>
                <Text style={styles.kvValue}>{formatKes(dashboardQuery.data?.stats?.totalContributed || 0)}</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>{t('overdueItems')}</Text>
                <Text style={styles.kvValue}>{dashboardQuery.data?.stats?.overdueCount ?? 0}</Text>
              </View>
            </Card>

            <Card style={styles.dangerCard}>
              <Text style={styles.dangerTitle}>{t('dangerZone')}</Text>
              <Text style={styles.itemMeta}>{t('dangerDesc')}</Text>
              <Pressable
                style={styles.dangerBtn}
                onPress={() => void Linking.openURL(`${webBase}/settings`)}
              >
                <Text style={styles.dangerBtnText}>{t('manageOnWeb')}</Text>
              </Pressable>
            </Card>

            <View style={{ height: 24 + insets.bottom + 64 }} />
          </ScrollView>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.green} />
            }
          >
            <Text style={styles.sectionLabel}>{t('deskSections')}</Text>
            <View style={styles.tilesGrid}>
              {tabSections.map(renderTile)}
            </View>
            {tab === 'group' && (
              <Card style={styles.dangerCard}>
                <Text style={styles.dangerTitle}>{t('dangerZone')}</Text>
                <Text style={styles.itemMeta}>{t('dangerDesc')}</Text>
                <Pressable
                  style={styles.dangerBtn}
                  onPress={() => void Linking.openURL(`${webBase}/settings`)}
                >
                  <Text style={styles.dangerBtnText}>{t('manageOnWeb')}</Text>
                </Pressable>
              </Card>
            )}
            {tabSections.length === 0 && (
              <Card><Text style={styles.itemMeta}>{t('noSectionsInTab')}</Text></Card>
            )}
            <View style={{ height: 24 + insets.bottom + 64 }} />
          </ScrollView>
        )}
      </View>

      {/* Bottom nav — grouped desk sections */}
      <View style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {TABS.map((tb) => {
          const active = tab === tb.key;
          const badge = tb.key === 'home' ? pendingTotal : 0;
          return (
            <Pressable key={tb.key} style={styles.navBtn} onPress={() => pickTab(tb.key)}>
              <View>
                <Ionicons name={tb.icon as any} size={21} color={active ? '#7c3aed' : colors.muted} />
                {badge > 0 && (
                  <View style={styles.navBadge}>
                    <Text style={styles.navBadgeText}>{badge > 99 ? '99+' : badge}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.navLabel, active && { color: '#7c3aed' }]}>{t(tb.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    marginBottom: 4,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: '900', color: c.ink },
  headerSub: { fontSize: 12, color: c.muted, marginTop: 1, textTransform: 'capitalize' },
  closeBtn: { padding: 8 },
  scrollContent: { paddingVertical: 16, gap: 14 },
  heroCard: { backgroundColor: '#f5f0ff', borderColor: '#e9d5ff' },
  heroLabel: { color: '#7c3aed', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  heroTitle: { color: c.ink, fontSize: 20, fontWeight: '900', marginTop: 4 },
  heroSub: { color: c.muted, fontSize: 13, marginTop: 2 },
  attentionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 16,
    borderWidth: 1, borderColor: '#e9d5ff',
    padding: 14,
  },
  attentionIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: '#f5f0ff', alignItems: 'center', justifyContent: 'center',
  },
  attentionBadge: {
    position: 'absolute', top: -6, right: -6,
    backgroundColor: c.red, borderRadius: 100,
    minWidth: 20, height: 20, paddingHorizontal: 5,
    alignItems: 'center', justifyContent: 'center',
  },
  attentionBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  attentionTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  attentionSub: { color: c.muted, fontSize: 12, fontWeight: '600', marginTop: 1 },
  sectionLabel: {
    color: c.muted, fontSize: 11, fontWeight: '800',
    letterSpacing: 1, paddingLeft: 4,
  },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  kvLabel: { color: c.muted, fontSize: 13, fontWeight: '700' },
  kvValue: { color: c.ink, fontSize: 14, fontWeight: '900' },
  divider: { height: 1, backgroundColor: c.line },
  tilesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48%', flexGrow: 1,
    backgroundColor: c.white, borderRadius: 16,
    borderWidth: 1, borderColor: c.line,
    padding: 14, gap: 8,
  },
  tileIcon: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: '#f5f0ff', alignItems: 'center', justifyContent: 'center',
  },
  tileTitle: { color: c.ink, fontSize: 13, fontWeight: '800' },
  tileSub: { color: c.muted, fontSize: 10, fontWeight: '600' },
  badgeDot: {
    position: 'absolute', top: -6, right: -6,
    backgroundColor: c.red, borderRadius: 100,
    minWidth: 18, height: 18, paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  itemMeta: { color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  dangerCard: { borderColor: `${c.red}40`, backgroundColor: `${c.red}08` },
  dangerTitle: { color: c.red, fontSize: 15, fontWeight: '900' },
  dangerBtn: {
    marginTop: 10, alignSelf: 'flex-start',
    backgroundColor: `${c.red}15`, borderRadius: 10,
    paddingVertical: 8, paddingHorizontal: 14,
    borderWidth: 1, borderColor: `${c.red}30`,
  },
  dangerBtnText: { color: c.red, fontSize: 12, fontWeight: '800' },
  bottomNav: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: c.line,
    backgroundColor: c.white,
    paddingTop: 8,
  },
  navBtn: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6 },
  navLabel: { fontSize: 10, fontWeight: '700', color: c.muted },
  navBadge: {
    position: 'absolute', top: -5, right: -10,
    backgroundColor: c.red, borderRadius: 100,
    minWidth: 16, height: 16, paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center',
  },
  navBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900' },
}));
