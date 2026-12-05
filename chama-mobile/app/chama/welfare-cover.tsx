import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import ContinueOnWebCard from '../../src/components/ContinueOnWebCard';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useArrearsAgeing, useHouseholds, useMyCoverage, useSendArrearsReminders } from '../../src/features/burial/hooks';
import { Household } from '../../src/features/burial/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const COVERAGE_META: Record<string, { key: I18nKey; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  covered: { key: 'coverCovered', color: colors.positive, icon: 'shield-checkmark' },
  waiting_period: { key: 'coverWaiting', color: colors.orange, icon: 'time' },
  at_risk: { key: 'coverAtRiskArrears', color: colors.orange, icon: 'alert-circle' },
  out_of_good_standing: { key: 'coverOutOfStanding', color: colors.red, icon: 'alert-circle' },
  lapsed: { key: 'coverLapsed', color: colors.red, icon: 'close-circle' },
};

export default function WelfareCoverScreen() {
  const { t } = useI18n();
  const { isOfficial, activeWorkspace } = useWorkspace();
  const coverageQuery = useMyCoverage(!isOfficial);
  const householdsQuery = useHouseholds(isOfficial);

  const coverage = coverageQuery.data;
  const meta = coverage ? COVERAGE_META[coverage.status] || { key: 'statusPending' as I18nKey, color: colors.muted, icon: 'help-circle' as const } : null;
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const memberName = (m: any): string => {
    const u = m?.user_id;
    if (!u) return t('memberFallback');
    return [u.first_name, u.last_name].filter(Boolean).join(' ') || t('memberFallback');
  };

  const refresh = () => {
    void coverageQuery.refetch();
    void householdsQuery.refetch();
  };

  // Members render the dashboard immediately — the cover strip fills in
  // once coverage loads, and shortcuts don't depend on it.
  const loading = isOfficial && householdsQuery.isLoading;
  const errored = isOfficial && householdsQuery.isError;
  const households = householdsQuery.data?.households || [];

  return (
    <Screen>
      <ScreenHeader title={t('welfareCover')} subtitle={t('welfareSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={coverageQuery.isRefetching || householdsQuery.isRefetching} onRefresh={refresh} tintColor={colors.green} />}
      >
        {loading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : errored ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('coverLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={refresh}
          />
        ) : isOfficial ? (
          <>
            {households.length === 0 ? (
              <EmptyState
                icon="home-outline"
                title={t('noHouseholds')}
                description={t('noHouseholdsDesc')}
              />
            ) : (
              households.map((h: Household) => (
                <Card key={h._id} style={styles.rowCard}>
                  <Ionicons name="home-outline" size={20} color={colors.green} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{h.household_name || t('householdFallback')}</Text>
                    <Text style={styles.rowSub}>
                      {t('membersCount', { count: h.members?.length ?? 0 })}
                      {h.contribution_config?.method ? ` · ${String(h.contribution_config.method).replace(/_/g, ' ')}` : ''}
                    </Text>
                    {h.members && h.members.length > 0 && (
                      <Text style={styles.rowMembers} numberOfLines={1}>
                        {h.members.map(memberName).join(', ')}
                      </Text>
                    )}
                  </View>
                </Card>
              ))
            )}
            <Pressable style={styles.rowCard} onPress={() => router.push('/chama/legacy-imports' as any)}>
              <Ionicons name="archive-outline" size={20} color={colors.green} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('legacyImports')}</Text>
                <Text style={styles.rowSub}>{t('legacyImportsSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
            <Pressable style={styles.rowCard} onPress={() => router.push('/chama/reports' as any)}>
              <Ionicons name="stats-chart-outline" size={20} color={colors.green} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{t('reports')}</Text>
                <Text style={styles.rowSub}>{t('reportsSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
            <ArrearsAgeingSection />
            <ContinueOnWebCard
              title={t('householdMgmt')}
              description={t('householdMgmtDesc')}
              url={`https://app.chamamanager.co.ke/workspace/${workspaceId}/burial-households`}
            />
          </>
        ) : (
          <MemberWelfareDashboard coverage={coverage} meta={meta} workspaceId={workspaceId} />
        )}
      </ScrollView>
    </Screen>
  );
}

// Member-facing "Welfare & Cover" dashboard — the programme-level view.
// Personal cover detail (status, dependants, arrears) lives on /chama/my-cover.
function MemberWelfareDashboard({
  coverage,
  meta,
  workspaceId,
}: {
  coverage: any;
  meta: { key: I18nKey; color: string; icon: keyof typeof Ionicons.glyphMap } | null;
  workspaceId?: string;
}) {
  const { t } = useI18n();
  const casesQuery = useQuery({
    queryKey: ['burial-cases', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/burial-chama/chama/${workspaceId}/cases`));
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.cases)) return res.cases;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 60_000,
  });
  const cases: any[] = Array.isArray(casesQuery.data) ? casesQuery.data : [];
  const recent = cases.slice(0, 3);

  const caseName = (c: any) =>
    c?.deceased?.full_name || c?.deceased_name || c?.case_number || t('burialCaseFallback');

  return (
    <>
      {/* Personal cover strip → My Cover detail screen */}
      <Pressable
        style={({ pressed }) => [styles.memberCoverCard, pressed && { opacity: 0.9 }]}
        onPress={() => router.push('/chama/my-cover' as any)}
        accessibilityRole="button"
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.memberCoverTitle}>{t('welfareAndCover')}</Text>
          <Text style={styles.memberCoverSub}>
            {meta ? t(meta.key) : t('statusPending')}
            {(coverage?.dependants?.length ?? 0) > 0
              ? ` · ${coverage.dependants.length} ${t('coveredDependants').toLowerCase()}`
              : ''}
          </Text>
        </View>
        <View style={styles.memberCoverCta}>
          <Text style={styles.memberCoverCtaText}>{t('viewMyCover')}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.green} />
        </View>
      </Pressable>

      {/* Recent cases */}
      {recent.length > 0 && (
        <>
          <Text style={styles.sectionLabel}>{t('recentCases')}</Text>
          {recent.map((c: any) => (
            <Pressable
              key={c._id || c.id}
              style={({ pressed }) => [styles.rowCard, pressed && { opacity: 0.85 }]}
              onPress={() => router.push('/chama/burial-cases' as any)}
              accessibilityRole="button"
            >
              <Ionicons name="medical-outline" size={18} color={colors.red} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{caseName(c)}</Text>
                <Text style={styles.rowSub}>{String(c.status || '').replace(/_/g, ' ')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          ))}
        </>
      )}

      {/* Welfare shortcuts */}
      <Text style={styles.sectionLabel}>{t('welfareShortcuts')}</Text>
      <Card style={styles.shortcutCard}>
        <ShortcutRow icon="cash-outline" title={t('welfareContributions')} sub={t('welfareContributionsSub')} onPress={() => router.push('/contributions' as any)} />
        <View style={styles.divider} />
        <ShortcutRow icon="exit-outline" title={t('casePayouts')} sub={t('casePayoutsSub')} onPress={() => router.push('/chama/burial-cases?tab=payouts' as any)} />
        <View style={styles.divider} />
        <ShortcutRow icon="medkit-outline" title={t('burialCases')} sub={t('burialCasesSub')} onPress={() => router.push('/chama/burial-cases' as any)} />
        <View style={styles.divider} />
        <ShortcutRow icon="document-text-outline" title={t('myStatement')} sub={t('memberStmtSub')} onPress={() => router.push('/chama/member-statement' as any)} />
      </Card>
    </>
  );
}

function ShortcutRow({ icon, title, sub, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.shortcutRow, pressed && { opacity: 0.7 }]} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icon} size={18} color={colors.green} />
      <View style={{ flex: 1 }}>
        <Text style={styles.shortcutTitle}>{title}</Text>
        <Text style={styles.shortcutSub}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

const ARREARS_BUCKETS = ['0-30', '31-60', '61-90', '90+'];
const ARREARS_BUCKET_COLORS: Record<string, string> = {
  '0-30': colors.orange,
  '31-60': colors.orange,
  '61-90': colors.red,
  '90+': colors.red,
};
const REMINDER_ROLES = ['chairperson', 'treasurer', 'secretary'];

function ArrearsAgeingSection() {
  const { t } = useI18n();
  const { role } = useWorkspace();
  const ageingQuery = useArrearsAgeing();
  const sendReminders = useSendArrearsReminders();
  const data = ageingQuery.data;

  if (ageingQuery.isLoading || !data) return null;

  const members = data.members || [];
  const canRemind = REMINDER_ROLES.includes(role) && (data.totals?.members_in_arrears ?? 0) > 0;

  const confirmReminders = () => {
    appAlert(t('sendReminders'), t('remindersConfirmDesc'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('sendReminders'),
        onPress: () => {
          sendReminders.mutate(undefined, {
            onSuccess: (result) => appAlert(t('actionDone'), t('remindersResult', { count: result?.reminded ?? 0 })),
            onError: (e: any) => appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || ''),
          });
        },
      },
    ]);
  };

  return (
    <Card style={styles.arrearsCard}>
      <View style={styles.arrearsHeader}>
        <Text style={styles.arrearsTitle}>{t('arrearsAgeing')}</Text>
        <Text style={styles.arrearsTotal}>
          {t('arrearsMembersInArrears')}: {data.totals?.members_in_arrears ?? 0} · {formatKes(data.totals?.total_outstanding)}
        </Text>
      </View>

      {members.length === 0 ? (
        <Text style={styles.arrearsEmpty}>{t('arrearsNoArrears')}</Text>
      ) : (
        <>
          <View style={styles.arrearsBuckets}>
            {ARREARS_BUCKETS.map((bucket) => {
              const b = data.buckets?.[bucket];
              const color = ARREARS_BUCKET_COLORS[bucket];
              return (
                <View key={bucket} style={[styles.arrearsBucket, { borderColor: `${color}40` }]}>
                  <Text style={[styles.arrearsBucketLabel, { color }]}>{bucket}d</Text>
                  <Text style={styles.arrearsBucketAmount}>{formatKes(b?.amount)}</Text>
                  <Text style={styles.arrearsBucketCount}>{b?.obligations ?? 0}</Text>
                </View>
              );
            })}
          </View>

          <ScrollView style={styles.arrearsList} nestedScrollEnabled>
            {members.map((m) => {
              const color = ARREARS_BUCKET_COLORS[m.bucket] || colors.muted;
              return (
                <View key={m.membership_id} style={styles.arrearsRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.arrearsName}>{m.member_name}</Text>
                    <Text style={styles.arrearsMeta}>
                      {t('arrearsOldest', { days: m.oldest_days_overdue })} · {m.obligations} item{m.obligations === 1 ? '' : 's'}
                    </Text>
                  </View>
                  <Text style={styles.arrearsAmount}>{formatKes(m.outstanding)}</Text>
                  <View style={[styles.arrearsBadge, { backgroundColor: `${color}18` }]}>
                    <Text style={[styles.arrearsBadgeText, { color }]}>{m.bucket}d</Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          {canRemind && (
            <Pressable
              style={[styles.arrearsBtn, sendReminders.isPending && { opacity: 0.6 }]}
              disabled={sendReminders.isPending}
              onPress={confirmReminders}
            >
              <Ionicons name="notifications-outline" size={16} color={colors.green} />
              <Text style={styles.arrearsBtnText}>
                {sendReminders.isPending ? t('submitting') : t('sendReminders')}
              </Text>
            </Pressable>
          )}
        </>
      )}
    </Card>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  rowMembers: { fontSize: 12, color: c.muted, marginTop: 4 },
  memberCoverCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.green, borderRadius: 18, padding: 16,
  },
  memberCoverTitle: { color: '#fff', fontSize: 15, fontWeight: '900' },
  memberCoverSub: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 3, textTransform: 'capitalize' },
  memberCoverCta: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#fff', borderRadius: 100, paddingVertical: 7, paddingHorizontal: 12 },
  memberCoverCtaText: { color: c.green, fontSize: 12, fontWeight: '800' },
  shortcutCard: { paddingVertical: 4 },
  shortcutRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  shortcutTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  shortcutSub: { fontSize: 11, color: c.muted, marginTop: 1 },
  divider: { height: 1, backgroundColor: c.line, marginLeft: 44 },
  arrearsCard: { padding: 16, gap: 10 },
  arrearsHeader: { gap: 2 },
  arrearsTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  arrearsTotal: { fontSize: 12, color: c.muted },
  arrearsEmpty: { fontSize: 13, color: c.muted, fontStyle: 'italic' },
  arrearsBuckets: { flexDirection: 'row', gap: 8 },
  arrearsBucket: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  arrearsBucketLabel: { fontSize: 11, fontWeight: '800' },
  arrearsBucketAmount: { fontSize: 11, fontWeight: '700', color: c.ink },
  arrearsBucketCount: { fontSize: 10, color: c.muted },
  arrearsList: { maxHeight: 240 },
  arrearsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.line,
  },
  arrearsName: { fontSize: 13, fontWeight: '700', color: c.ink },
  arrearsMeta: { fontSize: 11, color: c.muted, marginTop: 1 },
  arrearsAmount: { fontSize: 13, fontWeight: '800', color: c.ink },
  arrearsBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  arrearsBadgeText: { fontSize: 10, fontWeight: '800' },
  arrearsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: c.green,
    borderRadius: 12,
    paddingVertical: 11,
    marginTop: 4,
  },
  arrearsBtnText: { color: c.green, fontSize: 13, fontWeight: '800' },
}));
