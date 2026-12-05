import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { useCommandCentre } from '../../src/features/burial/hooks';
import { useI18n } from '../../src/i18n/LanguageContext';

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, color ? { color } : null]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export default function BurialCommandCentreScreen() {
  const { t } = useI18n();
  const query = useCommandCentre();
  const data = query.data;

  const members = data?.members || { total: 0, by_status: {}, active: 0 };
  const cover = data?.cover || { households: 0, beneficiaries: 0, pending_verification: 0 };
  const cases = data?.cases || { total: 0, open: 0, awaiting_review: 0, committee: 0, payout_pending: 0, settled: 0, attention: [] };
  const arrears = data?.arrears;
  const fund = data?.fund;
  const fundraising = data?.fundraising || { active_campaigns: 0, raised: '0', goal: '0' };

  const attentionItems = cases.attention || [];

  return (
    <Screen>
      <ScreenHeader title={t('commandCentre')} subtitle={t('commandCentreSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.green} />}
      >
        {query.isLoading ? (
          <LoadingSkeleton />
        ) : query.isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('loadFailed')} description={t('tryAgain')} />
        ) : !data ? (
          <EmptyState icon="analytics-outline" title={t('commandCentre')} description={t('ccNoData')} />
        ) : (
          <>
            {/* Membership & cover */}
            <Card style={styles.card}>
              <SectionTitle>{t('ccMembership')}</SectionTitle>
              <View style={styles.statRow}>
                <Stat label={t('ccTotalMembers')} value={String(members.total)} />
                <Stat label={t('ccActiveMembers')} value={String(members.active || 0)} color={colors.positive} />
                <Stat label={t('ccHouseholds')} value={String(cover.households)} />
              </View>
              <View style={styles.statRow}>
                <Stat label={t('ccBeneficiaries')} value={String(cover.beneficiaries)} />
                <Stat
                  label={t('ccPendingVerification')}
                  value={String(cover.pending_verification)}
                  color={cover.pending_verification > 0 ? colors.orange : undefined}
                />
              </View>
            </Card>

            {/* Fund health */}
            <Card style={styles.card}>
              <SectionTitle>{t('ccFundHealth')}</SectionTitle>
              {fund ? (
                <>
                  <View style={styles.statRow}>
                    <Stat label={t('ccWelfareBalance')} value={formatKes(fund.welfare_balance)} />
                    <Stat label={t('ccAvailableForCases')} value={formatKes(fund.available_for_cases)} color={colors.positive} />
                  </View>
                  {fund.below_reserve ? (
                    <View style={styles.warnRow}>
                      <Ionicons name="warning-outline" size={16} color={colors.orange} />
                      <Text style={styles.warnText}>{t('ccBelowReserve')}</Text>
                    </View>
                  ) : null}
                </>
              ) : (
                <Text style={styles.muted}>{t('ccFundUnavailable')}</Text>
              )}
              {Number(fundraising.active_campaigns) > 0 ? (
                <View style={styles.fundraisingRow}>
                  <Ionicons name="megaphone-outline" size={16} color={colors.green} />
                  <Text style={styles.fundraisingText}>
                    {fundraising.active_campaigns} {t('ccActiveCampaigns')} · {formatKes(fundraising.raised)} / {formatKes(fundraising.goal)}
                  </Text>
                </View>
              ) : null}
            </Card>

            {/* Cases */}
            <Card style={styles.card}>
              <SectionTitle>{t('ccBurialOps')}</SectionTitle>
              <View style={styles.statRow}>
                <Stat label={t('ccCasesTotal')} value={String(cases.total)} />
                <Stat label={t('ccAwaitingReview')} value={String(cases.awaiting_review)} color={cases.awaiting_review > 0 ? colors.orange : undefined} />
                <Stat label={t('ccCommittee')} value={String(cases.committee)} />
              </View>
              <View style={styles.statRow}>
                <Stat label={t('ccPayoutPending')} value={String(cases.payout_pending)} color={cases.payout_pending > 0 ? colors.red : undefined} />
                <Stat label={t('ccSettled')} value={String(cases.settled)} color={colors.positive} />
                <Stat label={t('ccOpen')} value={String(cases.open)} />
              </View>
            </Card>

            {/* Attention centre */}
            <Card style={styles.card}>
              <View style={styles.sectionHeaderRow}>
                <SectionTitle>{t('ccAttention')}</SectionTitle>
                <Pressable onPress={() => router.push('/chama/burial-cases' as any)} hitSlop={8}>
                  <Text style={styles.viewAll}>{t('viewAll')}</Text>
                </Pressable>
              </View>
              {attentionItems.length === 0 ? (
                <Text style={styles.muted}>{t('ccAllClear')}</Text>
              ) : (
                attentionItems.map((item: any) => (
                  <Pressable
                    key={item.case_id}
                    style={styles.attentionRow}
                    onPress={() => router.push(`/chama/burial-cases/${item.case_id}` as any)}
                  >
                    <View style={[styles.stageDot, { backgroundColor: item.stage === 'payout' ? colors.red : colors.orange }]} />
                    <View style={styles.attentionBody}>
                      <Text style={styles.attentionTitle} numberOfLines={1}>
                        {item.case_number || t('caseLabel')}
                        {item.deceased_name ? ` · ${item.deceased_name}` : ''}
                      </Text>
                      <Text style={styles.attentionSub} numberOfLines={1}>
                        {item.stage === 'payout' ? t('ccStagePayout') : t('ccStageReview')}
                        {item.approved_amount != null ? ` · ${formatKes(item.approved_amount)}` : ''}
                        {item.reported_at ? ` · ${new Date(item.reported_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` : ''}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                  </Pressable>
                ))
              )}
            </Card>

            {/* Arrears */}
            {arrears ? (
              <Card style={styles.card}>
                <View style={styles.sectionHeaderRow}>
                  <SectionTitle>{t('ccArrears')}</SectionTitle>
                  <Pressable onPress={() => router.push('/chama/welfare-cover' as any)} hitSlop={8}>
                    <Text style={styles.viewAll}>{t('viewAll')}</Text>
                  </Pressable>
                </View>
                <View style={styles.statRow}>
                  <Stat label={t('ccMembersInArrears')} value={String(arrears.members_in_arrears ?? 0)} color={Number(arrears.members_in_arrears) > 0 ? colors.orange : undefined} />
                  <Stat label={t('ccOutstanding')} value={formatKes(arrears.total_outstanding)} />
                </View>
                {(arrears.top_members || []).slice(0, 3).map((m: any) => (
                  <View key={m.membership_id} style={styles.arrearsRow}>
                    <Text style={styles.arrearsName} numberOfLines={1}>{m.member_name || t('memberFallback')}</Text>
                    <Text style={styles.arrearsAmount}>{formatKes(m.outstanding)}</Text>
                  </View>
                ))}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  card: { gap: 10 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: c.ink, letterSpacing: 0.3 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  viewAll: { fontSize: 12, fontWeight: '600', color: c.green },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: c.surfaceAlt, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center' },
  statValue: { fontSize: 16, fontWeight: '800', color: c.ink },
  statLabel: { fontSize: 10, fontWeight: '600', color: c.muted, marginTop: 2, textAlign: 'center' },
  statSub: { fontSize: 9, color: c.muted, marginTop: 1 },
  warnRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.chipAmber, borderRadius: 8, padding: 8 },
  warnText: { fontSize: 12, fontWeight: '600', color: c.orange },
  muted: { fontSize: 12, color: c.muted },
  fundraisingRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fundraisingText: { fontSize: 12, color: c.ink },
  attentionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  stageDot: { width: 8, height: 8, borderRadius: 4 },
  attentionBody: { flex: 1 },
  attentionTitle: { fontSize: 13, fontWeight: '600', color: c.ink },
  attentionSub: { fontSize: 11, color: c.muted, marginTop: 1 },
  arrearsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  arrearsName: { fontSize: 12, color: c.ink, flex: 1, marginRight: 8 },
  arrearsAmount: { fontSize: 12, fontWeight: '700', color: c.orange },
}));
