import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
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

  const loading = isOfficial ? householdsQuery.isLoading : coverageQuery.isLoading;
  const errored = isOfficial ? householdsQuery.isError : coverageQuery.isError;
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
        ) : coverage ? (
          <>
            <Card style={styles.coverCard}>
              {meta && (
                <View style={styles.coverTop}>
                  <Ionicons name={meta.icon} size={26} color={meta.color} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.coverStatus, { color: meta.color }]}>{t(meta.key)}</Text>
                    {coverage.lapse_reason ? (
                      <Text style={styles.coverReason}>{coverage.lapse_reason}</Text>
                    ) : null}
                  </View>
                </View>
              )}
              {coverage.status === 'waiting_period' && coverage.days_remaining != null && (
                <Text style={styles.coverMeta}>
                  {t('coverBeginsIn', { days: coverage.days_remaining })}
                </Text>
              )}
              {(coverage.arrears_amount ?? 0) > 0 && (
                <Text style={styles.coverMeta}>
                  {t('arrearsOutstanding', { amount: formatKes(coverage.arrears_amount), months: coverage.arrears_months ?? 0 })}
                </Text>
              )}
              {coverage.covered_since && coverage.status === 'covered' && (
                <Text style={styles.coverMeta}>
                  {t('coveredSinceLong', { date: new Date(coverage.covered_since).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' }) })}
                </Text>
              )}
              {coverage.household?.name && (
                <Text style={styles.coverMeta}>{t('householdLabel', { name: coverage.household.name })}</Text>
              )}
            </Card>

            {(coverage.dependants?.length ?? 0) > 0 && (
              <>
                <Text style={styles.sectionLabel}>{t('coveredDependants')}</Text>
                {coverage.dependants!.map((d, i) => (
                  <Card key={i} style={styles.depCard}>
                    <Ionicons name="heart" size={16} color={colors.red} />
                    <Text style={styles.depName}>
                      {[d.first_name, d.last_name].filter(Boolean).join(' ') || t('dependantFallback')}
                    </Text>
                    <Text style={styles.depRel}>{d.relationship || ''}</Text>
                  </Card>
                ))}
              </>
            )}

            <Pressable style={styles.statementBtn} onPress={() => router.push('/chama/member-statement' as any)}>
              <Ionicons name="document-text-outline" size={18} color={colors.green} />
              <Text style={styles.statementBtnText}>{t('viewFullStatement')}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.green} />
            </Pressable>
          </>
        ) : (
          <EmptyState
            icon="shield-outline"
            title={t('coverUnavailable')}
            description={t('coverUnavailableDesc')}
          />
        )}
      </ScrollView>
    </Screen>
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
  coverCard: { padding: 18, gap: 10 },
  coverTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  coverStatus: { fontSize: 18, fontWeight: '800' },
  coverReason: { fontSize: 13, color: c.muted, marginTop: 2 },
  coverMeta: { fontSize: 13, color: c.muted },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  depCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  depName: { flex: 1, fontSize: 14, fontWeight: '700', color: c.ink },
  depRel: { fontSize: 12, color: c.muted, textTransform: 'capitalize' },
  statementBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: c.green,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
    justifyContent: 'center',
    minHeight: 48,
  },
  statementBtnText: { color: c.green, fontSize: 14, fontWeight: '800' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  rowMembers: { fontSize: 12, color: c.muted, marginTop: 4 },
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
