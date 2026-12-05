import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from '@/src/settings/haptics';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useMobileNav, ResolvedNavItem } from '../../src/navigation/useMobileNav';
import { useMembers } from '../../src/features/members/hooks';
import { useMeetings } from '../../src/features/meetings/hooks';
import { usePolls } from '../../src/features/polls/hooks';
import { useTrustScore } from '../../src/features/trustScore/hooks';
import { useMgrOverview } from '../../src/features/mgr/hooks';
import { useDisputes } from '../../src/features/disputes/hooks';
import { useWorkspaceDashboard } from '../../src/features/members/useWorkspaceDashboard';
import GroupSnapshotCard from '../../src/features/members/components/GroupSnapshotCard';
import TrustAuditSection from '../../src/features/audit/components/TrustAuditSection';
import WorkspaceSwitcherSheet from '../../src/components/WorkspaceSwitcherSheet';
import ContinueOnWebCard from '../../src/components/ContinueOnWebCard';
import AreaIcon from '../../src/components/AreaIcon';
import EmptyState from '../../src/components/EmptyState';
import { colors, Screen, themedSheet } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

// Spec §4 — Chama workspace grouped by purpose. Items are still filtered
// by the nav registry (module / role / shell), keyed lookups just decide
// which section each feature lands in.
const NAV_GROUPS: { titleKey: I18nKey; keys: string[] }[] = [
  { titleKey: 'grpCommunity', keys: ['members', 'officials', 'beneficiaries'] },
  { titleKey: 'grpGovernance', keys: ['meetings', 'polls'] },
  { titleKey: 'grpServices', keys: ['mgr', 'assets', 'equipment-hire', 'fundraising', 'welfare-cover', 'burial-cases', 'member-statement', 'legacy-imports', 'burial-setup'] },
  { titleKey: 'grpTrust', keys: ['trust-score', 'disputes'] },
];

function ChamaScreenInner() {
  const { t } = useI18n();
  const { activeWorkspace, role, isOfficial } = useWorkspace();
  const { all } = useMobileNav();

  const [search, setSearch] = useState('');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  // Live queries for dashboard metrics
  const membersQuery = useMembers();
  const meetingsQuery = useMeetings();
  const pollsQuery = usePolls();
  const trustScoreQuery = useTrustScore();
  const disputesQuery = useDisputes('open');
  const dashboardQuery = useWorkspaceDashboard();
  const mgrQuery = useMgrOverview();

  // Dynamic live subtitles
  const getSubtitle = (key: string) => {
    if (key === 'members') {
      const count = dashboardQuery.data?.stats?.memberCount ?? membersQuery.data?.length;
      return count !== undefined ? t('subMembersCount', { count }) : t('subMemberRoster');
    }
    if (key === 'officials') {
      return t('subOfficials');
    }
    if (key === 'meetings') {
      const next = meetingsQuery.data?.[0];
      const when = next?.startsAt || next?.scheduled_at;
      return when
        ? t('subNextMeeting', { when: new Date(when).toLocaleDateString('en-KE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) })
        : t('subNoMeetings');
    }
    if (key === 'polls') {
      const open = (pollsQuery.data || []).filter(p => p.status === 'open').length;
      return open > 0 ? t('subOpenPolls', { count: open }) : t('subNoVotes');
    }
    if (key === 'trust-score') {
      const score = trustScoreQuery.data?.score;
      return score !== undefined ? t('subTrustScore', { score }) : t('subTrustFallback');
    }
    if (key === 'mgr') {
      const overview = mgrQuery.data;
      if (mgrQuery.isLoading) return t('mgrLoading');
      if (!overview?.hasPolicy) return t('mgrNoRotation');
      const round = overview.currentRound;
      return round ? t('subMgrRound', { n: round.round_number, status: round.status }) : t('subMgrActive');
    }
    if (key === 'disputes') {
      const open = disputesQuery.data?.disputes?.length;
      return open ? t('subOpenDisputes', { count: open }) : t('subDisputesFallback');
    }
    return '';
  };

  // Only show rows that are ready (exclude raw "coming soon" clutter from demo)
  const availableItems = useMemo(() => {
    return all.filter(i => i.tier !== 3);
  }, [all]);

  const byKey = useMemo(() => {
    const map = new Map<string, ResolvedNavItem>();
    availableItems.forEach(item => map.set(item.key, item));
    return map;
  }, [availableItems]);

  const q = search.toLowerCase();
  const groups = useMemo(() => {
    return NAV_GROUPS.map(group => ({
      ...group,
      items: group.keys
        .map(key => byKey.get(key))
        .filter((item): item is ResolvedNavItem => Boolean(item))
        .filter(item => !q || item.label.toLowerCase().includes(q)),
    })).filter(group => group.items.length > 0);
  }, [byKey, q]);

  const handleRowPress = async (item: ResolvedNavItem) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    switch (item.key) {
      case 'members':
        router.push('/chama/members' as any);
        break;
      case 'officials':
        router.push('/chama/officials' as any);
        break;
      case 'beneficiaries':
        router.push('/chama/beneficiaries' as any);
        break;
      case 'welfare-cover':
        router.push('/chama/welfare-cover' as any);
        break;
      case 'meetings':
        router.push('/chama/meetings' as any);
        break;
      case 'polls':
        router.push('/chama/polls' as any);
        break;
      case 'trust-score':
        router.push('/chama/trust-score' as any);
        break;
      case 'fundraising':
        router.push('/chama/fundraising' as any);
        break;
      case 'equipment-hire':
        router.push('/chama/equipment-hire' as any);
        break;
      case 'member-statement':
        router.push('/chama/member-statement' as any);
        break;
      case 'legacy-imports':
        router.push('/chama/legacy-imports' as any);
        break;
      case 'burial-cases':
        router.push('/chama/burial-cases' as any);
        break;
      case 'burial-setup':
        router.push('/chama/burial-setup' as any);
        break;
      case 'mgr':
        router.push('/mgr' as any);
        break;
      case 'disputes':
        router.push('/chama/disputes' as any);
        break;
      case 'assets':
        router.push('/chama/assets' as any);
        break;
      case 'group-members':
        router.push('/chama/members' as any);
        break;
      default:
        break;
    }
  };

  return (
    <>
      <Screen padBottom={false}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={membersQuery.isRefetching || meetingsQuery.isRefetching}
              onRefresh={() => {
                membersQuery.refetch();
                meetingsQuery.refetch();
                pollsQuery.refetch();
              }}
              tintColor={colors.green}
            />
          }
        >
          {/* Header Row: Workspace Switcher & Role */}
          <View style={styles.headerRow}>
            <Pressable
              style={styles.switcherPill}
              onPress={() => setSwitcherOpen(true)}
              accessibilityRole="button"
            >
              <Text style={styles.workspaceTitle} numberOfLines={1}>
                {activeWorkspace?.name || t('fallbackChama')}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.ink} />
            </Pressable>

            <View style={styles.roleBadge}>
              <Ionicons name="checkmark-circle" size={13} color="#0F6B26" />
              <Text style={styles.roleText}>{role}</Text>
            </View>
          </View>

          {/* Group Overview Snapshot Card */}
          <GroupSnapshotCard
            memberCount={dashboardQuery.data?.stats?.memberCount ?? (membersQuery.data?.length || 0)}
            totalBalance={Number(dashboardQuery.data?.stats?.totalContributed || 0)}
            nextMeetingDate={dashboardQuery.data?.upcoming?.[0]?.title ?? meetingsQuery.data?.[0]?.title}
            openPollsCount={(pollsQuery.data || []).filter(p => p.status === 'open').length}
            trustScore={trustScoreQuery.data?.score ?? 100}
          />

          {/* Manage Area for Officials */}
          {isOfficial && (
            <Pressable
              style={({ pressed }) => [styles.manageCard, pressed && styles.pressed]}
              onPress={() => router.push('/leadership' as any)}
            >
              <View style={styles.manageIcon}>
                <Ionicons name="shield-checkmark" size={22} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.manageTitle}>{t('leadershipDesk')}</Text>
                <Text style={styles.manageSub}>{t('manageSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#ffffff" />
            </Pressable>
          )}

          {/* Search Box */}
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              placeholder={t('searchPlaceholder')}
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              clearButtonMode="while-editing"
            />
          </View>

          {/* Grouped module sections */}
          {groups.length === 0 && (
            <EmptyState icon="search-outline" title={t('nothingFound')} description={t('tryDifferentSearch')} />
          )}

          {groups.map((group) => {
            const isCollapsed = Boolean(collapsed[group.titleKey] && !q);
            return (
            <View key={group.titleKey} style={styles.groupSection}>
              <Pressable
                style={styles.sectionLabelRow}
                onPress={() => setCollapsed(prev => ({ ...prev, [group.titleKey]: !prev[group.titleKey] }))}
                accessibilityRole="button"
                accessibilityState={{ expanded: !isCollapsed }}
              >
                <Text style={styles.sectionLabel}>{t(group.titleKey)}</Text>
                <Ionicons name={isCollapsed ? 'chevron-down' : 'chevron-up'} size={14} color="#4F6455" />
              </Pressable>
              {!isCollapsed && (
              <View style={styles.listCard}>
                {group.items.map((item, idx) => {
                  const sub = getSubtitle(item.key);
                  return (
                    <View key={item.key}>
                      <Pressable
                        style={({ pressed }) => [styles.navRow, pressed && styles.rowPressed]}
                        onPress={() => handleRowPress(item)}
                      >
                        <AreaIcon name={item.icon} color={item.areaColor} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>{item.label}</Text>
                          {sub ? <Text style={styles.rowSubtitle}>{sub}</Text> : null}
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                      </Pressable>
                      {idx < group.items.length - 1 && <View style={styles.divider} />}
                    </View>
                  );
                })}
              </View>
              )}
            </View>
            );
          })}

          {/* Trust & Accountability Cryptographic Log Section */}
          <TrustAuditSection />

          {/* General ledger — full double-entry books, officials only */}
          {isOfficial && (
            <Pressable
              style={({ pressed }) => [styles.webToolCard, pressed && { opacity: 0.85 }]}
              onPress={() => router.push('/ledger')}
              accessibilityRole="button"
            >
              <Ionicons name="book-outline" size={20} color={colors.green} />
              <View style={{ flex: 1 }}>
                <Text style={styles.webToolTitle}>{t('ledgerTitle')}</Text>
                <Text style={styles.webToolDesc}>{t('ledgerDesc')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          )}
        </ScrollView>
      </Screen>

      <WorkspaceSwitcherSheet visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  webToolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 16,
  },
  webToolTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  webToolDesc: { color: c.muted, fontSize: 12, marginTop: 2 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  switcherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    paddingRight: 10,
  },
  workspaceTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: c.ink,
    letterSpacing: -0.4,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DDF1E1',
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  roleText: {
    color: '#0F6B26',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  manageCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0A3F22',
    padding: 16,
    borderRadius: 20,
  },
  manageIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
  manageSub: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    marginTop: 2,
  },
  dashboardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#0f766e',
    padding: 18,
    borderRadius: 22,
  },
  dashboardTitle: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '800',
  },
  dashboardSub: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    marginTop: 2,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: c.white,
    borderRadius: 18,
    paddingHorizontal: 16,
    minHeight: 50,
    shadowColor: '#0A3F22', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  searchInput: {
    flex: 1,
    color: c.ink,
    fontSize: 15,
    paddingVertical: 12,
  },
  groupSection: {
    gap: 8,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 4,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#4F6455',
    paddingLeft: 4,
    textTransform: 'uppercase',
  },
  listCard: {
    backgroundColor: c.white,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#0A3F22', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 64,
  },
  rowPressed: {
    backgroundColor: c.paper,
  },
  rowTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  rowSubtitle: {
    color: c.muted,
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: c.line,
    marginLeft: 70,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  groupTitle: {
    color: c.ink,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 8,
  },
  groupSubtitle: {
    color: c.muted,
    fontSize: 13,
    marginTop: 2,
    marginBottom: 16,
  },
}));

// ── Contribution-group shell ────────────────────────────────────────────
// Mirrors the web ContributionGroupLayout: community, money, group life —
// plus an organizer-only audit trail. Items come from the nav registry
// (shell: 'group'); this screen only decides grouping, subtitles and routes.
const GROUP_NAV_GROUPS: { titleKey: I18nKey; keys: string[] }[] = [
  { titleKey: 'grpCommunity', keys: ['group-members'] },
  { titleKey: 'grpMoney', keys: ['group-contributions', 'group-fund'] },
  { titleKey: 'grpGovernance', keys: ['group-meetings', 'group-polls', 'group-schedule'] },
  { titleKey: 'grpServices', keys: ['group-manage', 'group-settings'] },
  { titleKey: 'grpTrust', keys: ['group-updates', 'group-activity'] },
];

const GROUP_SUBTITLE_KEYS: Record<string, I18nKey> = {
  'group-members': 'rosterSub',
  'group-contributions': 'plansSub',
  'group-fund': 'fundSub',
  'group-meetings': 'groupMeetSub',
  'group-polls': 'groupPollSub',
  'group-schedule': 'groupScheduleSub',
  'group-updates': 'groupUpdatesSub',
  'group-activity': 'groupActivitySub',
  'group-manage': 'groupManageSub',
  'group-settings': 'groupSettingsSub',
};

function ContributionGroupScreen() {
  const { t } = useI18n();
  const { all } = useMobileNav();
  const { role, type } = useWorkspace();
  // Audit logs are organizer-only on the backend (requireGroupAuditAccess).
  const isOrganizer = type === 'contribution-group' && role === 'organizer';

  const items = all.filter((i) => i.shell === 'group' && (i.key !== 'group-activity' || isOrganizer));

  const groups = GROUP_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.keys
      .map((key) => items.find((i) => i.key === key))
      .filter((item): item is ResolvedNavItem => Boolean(item)),
  })).filter((group) => group.items.length > 0);

  const onPress = (item: ResolvedNavItem) => {
    switch (item.key) {
      case 'group-members':
        router.push('/chama/members' as any);
        break;
      case 'group-contributions':
        router.push('/contributions' as any);
        break;
      case 'group-fund':
        router.push('/group-fund' as any);
        break;
      case 'group-meetings':
        router.push('/chama/meetings' as any);
        break;
      case 'group-polls':
        router.push('/chama/polls' as any);
        break;
      case 'group-schedule':
        router.push('/group-schedule' as any);
        break;
      case 'group-activity':
        router.push('/group-activity' as any);
        break;
      case 'group-updates':
        router.push('/group-updates' as any);
        break;
      case 'group-manage':
        router.push('/group-manage' as any);
        break;
      case 'group-settings':
        router.push('/group-settings' as any);
        break;
      default:
        break;
    }
  };

  return (
    <Screen padBottom={false}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.groupTitle}>{t('communityTitle')}</Text>
        <Text style={styles.groupSubtitle}>{t('groupSubtitle')}</Text>

        {groups.map((group) => (
          <View key={group.titleKey} style={styles.groupSection}>
            <Text style={styles.sectionLabel}>{t(group.titleKey)}</Text>
            <View style={styles.listCard}>
              {group.items.map((item, index) => (
                <React.Fragment key={item.key}>
                  {index > 0 && <View style={styles.divider} />}
                  <Pressable
                    style={({ pressed }) => [styles.navRow, pressed && styles.rowPressed]}
                    onPress={() => onPress(item)}
                    accessibilityRole="button"
                  >
                    <AreaIcon name={item.icon} color={item.areaColor} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{item.label}</Text>
                      <Text style={styles.rowSubtitle}>{t(GROUP_SUBTITLE_KEYS[item.key] || 'plansSub')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          </View>
        ))}

        {/* Organizer tools — record contributions for members in person. */}
        {isOrganizer && (
          <Pressable
            style={({ pressed }) => [styles.webToolCard, pressed && { opacity: 0.85 }]}
            onPress={() => router.push('/record-contribution')}
            accessibilityRole="button"
          >
            <Ionicons name="cash-outline" size={20} color={colors.green} />
            <View style={{ flex: 1 }}>
              <Text style={styles.webToolTitle}>{t('recordContribution')}</Text>
              <Text style={styles.webToolDesc}>{t('rcSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>
        )}
      </ScrollView>
    </Screen>
  );
}

// ── Business shell ──────────────────────────────────────────────────────
// Mirrors the web business workspace: trading dashboard plus sales,
// expenses, inventory, kitchen tickets, rentals and staff. Marketplace
// publishing lives on the inventory screen; deeper settings stay web-only
// (ContinueOnWebCard on the dashboard points there).
const BUSINESS_NAV_GROUPS: { titleKey: I18nKey; keys: string[] }[] = [
  { titleKey: 'grpMoney', keys: ['biz-pos', 'biz-sales', 'biz-expenses'] },
  { titleKey: 'grpServices', keys: ['biz-inventory', 'biz-kitchen', 'biz-rentals'] },
  { titleKey: 'grpCommunity', keys: ['biz-customers', 'biz-suppliers', 'biz-staff'] },
];

const BUSINESS_SUBTITLE_KEYS: Record<string, I18nKey> = {
  'biz-dashboard': 'bizDashboardSub',
  'biz-pos': 'bizPosSub',
  'biz-sales': 'bizSalesSub',
  'biz-expenses': 'bizExpensesSub',
  'biz-inventory': 'bizInventorySub',
  'biz-kitchen': 'bizKitchenSub',
  'biz-rentals': 'bizRentalsSub',
  'biz-staff': 'bizStaffSub',
  'biz-customers': 'bizCustomersSub',
  'biz-suppliers': 'bizSuppliersSub',
};

function BusinessScreen() {
  const { t } = useI18n();
  const { all } = useMobileNav();
  const { activeWorkspace } = useWorkspace();

  const items = all.filter((i) => i.shell === 'business');
  const dashboardItem = items.find((i) => i.key === 'biz-dashboard');

  const groups = BUSINESS_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.keys
      .map((key) => items.find((i) => i.key === key))
      .filter((item): item is ResolvedNavItem => Boolean(item)),
  })).filter((group) => group.items.length > 0);

  const onPress = (item: ResolvedNavItem) => {
    switch (item.key) {
      case 'biz-dashboard':
        router.push('/business/dashboard' as any);
        break;
      case 'biz-pos':
        router.push('/business/pos' as any);
        break;
      case 'biz-sales':
        router.push('/business/sales' as any);
        break;
      case 'biz-expenses':
        router.push('/business/expenses' as any);
        break;
      case 'biz-inventory':
        router.push('/business/inventory' as any);
        break;
      case 'biz-customers':
        router.push('/business/customers' as any);
        break;
      case 'biz-suppliers':
        router.push('/business/suppliers' as any);
        break;
      case 'biz-kitchen':
        router.push('/business/kitchen' as any);
        break;
      case 'biz-rentals':
        router.push('/business/rentals' as any);
        break;
      case 'biz-staff':
        router.push('/business/staff' as any);
        break;
      default:
        break;
    }
  };

  return (
    <Screen padBottom={false}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.groupTitle}>{activeWorkspace?.name || t('bizWorkspaceFallback')}</Text>
        <Text style={styles.groupSubtitle}>{t('bizSubtitle')}</Text>

        {dashboardItem && (
          <Pressable
            style={({ pressed }) => [styles.dashboardCard, pressed && styles.rowPressed]}
            onPress={() => onPress(dashboardItem)}
            accessibilityRole="button"
          >
            <AreaIcon name={dashboardItem.icon} color="#ffffff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.dashboardTitle}>{dashboardItem.label}</Text>
              <Text style={styles.dashboardSub}>{t(BUSINESS_SUBTITLE_KEYS[dashboardItem.key] || 'bizDashboardSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.8)" />
          </Pressable>
        )}

        {groups.map((group) => (
          <View key={group.titleKey} style={styles.groupSection}>
            <Text style={styles.sectionLabel}>{t(group.titleKey)}</Text>
            <View style={styles.listCard}>
              {group.items.map((item, index) => (
                <React.Fragment key={item.key}>
                  {index > 0 && <View style={styles.divider} />}
                  <Pressable
                    style={({ pressed }) => [styles.navRow, pressed && styles.rowPressed]}
                    onPress={() => onPress(item)}
                    accessibilityRole="button"
                  >
                    <AreaIcon name={item.icon} color={item.areaColor} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{item.label}</Text>
                      <Text style={styles.rowSubtitle}>{t(BUSINESS_SUBTITLE_KEYS[item.key] || 'bizSalesSub')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          </View>
        ))}

        <ContinueOnWebCard
          title={t('bizWebToolsTitle')}
          description={t('bizWebToolsDesc')}
          url={`https://app.chamamanager.co.ke/workspace/${activeWorkspace?._id || activeWorkspace?.id}/business`}
        />
      </ScrollView>
    </Screen>
  );
}

export default function ChamaScreen() {
  const { type } = useWorkspace();
  if (type === 'contribution-group') return <ContributionGroupScreen />;
  if (type === 'business') return <BusinessScreen />;
  return <ChamaScreenInner />;
}
