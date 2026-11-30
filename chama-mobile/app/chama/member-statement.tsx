import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import SectionHeader from '../../src/components/SectionHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Label, Screen, Value, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const COVERAGE_LABELS: Record<string, { key: I18nKey; color: string }> = {
  covered: { key: 'coverCovered', color: colors.positive },
  waiting_period: { key: 'coverWaiting', color: colors.orange },
  at_risk: { key: 'coverAtRisk', color: colors.orange },
  out_of_good_standing: { key: 'coverOutOfStanding', color: colors.red },
  lapsed: { key: 'coverLapsed', color: colors.red },
};

export default function MemberStatementScreen() {
  const { t } = useI18n();
  const { membershipId } = useWorkspace();

  const statementQuery = useQuery({
    queryKey: ['member-balance', membershipId],
    enabled: Boolean(membershipId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/burial-chama/membership/${membershipId}/balance`));
      return res;
    },
    staleTime: 60_000,
  });

  const data = statementQuery.data;
  const coverage = data?.coverage;
  const cover = coverage ? COVERAGE_LABELS[coverage.status] || { key: 'statusPending' as I18nKey, color: colors.muted } : null;
  const dependants = Array.isArray(coverage?.dependants) ? coverage.dependants : [];

  return (
    <Screen>
      <ScreenHeader title={t('myStatement')} subtitle={t('memberStmtSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={statementQuery.isRefetching}
            onRefresh={() => { void statementQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {statementQuery.isLoading ? (
          <>
            <Card style={styles.summaryCard}>
              <LoadingSkeleton width={150} height={20} style={{ marginBottom: 12 }} />
              <LoadingSkeleton width={100} height={14} />
            </Card>
            <Card style={styles.historyCard}>
              <LoadingSkeleton width={200} height={16} style={{ marginBottom: 8 }} />
              <LoadingSkeleton width={150} height={14} />
            </Card>
          </>
        ) : statementQuery.isError ? (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorText}>{t('stmtLoadError')}</Text>
          </Card>
        ) : !data ? (
          <EmptyState
            icon="document-text-outline"
            title={t('noStatement')}
            description={t('noStatementDesc')}
          />
        ) : (
          <>
            {/* Balance summary */}
            <Card style={styles.summaryCard}>
              <Label>{t('outstandingDues')}</Label>
              <Value>{formatKes(data.balance ?? 0)}</Value>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('paid3mo')}</Text>
                  <Text style={styles.summaryValue}>{formatKes(data.paid ?? 0)}</Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('collectionRate')}</Text>
                  <Text style={styles.summaryValue}>{data.rate ?? 0}%</Text>
                </View>
              </View>
            </Card>

            {/* Burial cover */}
            <SectionHeader label={t('burialCover')} />
            <Card style={styles.coverCard}>
              {cover && (
                <View style={styles.coverTop}>
                  <Ionicons
                    name={cover.color === colors.red ? 'alert-circle' : cover.color === colors.orange ? 'time' : 'shield-checkmark'}
                    size={22}
                    color={cover.color}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.coverStatus, { color: cover.color }]}>{t(cover.key)}</Text>
                    {coverage?.lapse_reason ? (
                      <Text style={styles.coverReason}>{coverage.lapse_reason}</Text>
                    ) : null}
                  </View>
                </View>
              )}
              {coverage?.status === 'waiting_period' && coverage?.days_remaining != null && (
                <Text style={styles.coverMeta}>
                  {t('coverStartsIn', { days: coverage.days_remaining })}
                </Text>
              )}
              {(coverage?.arrears_amount ?? 0) > 0 && (
                <Text style={styles.coverMeta}>
                  {t('arrearsLine', { amount: formatKes(coverage.arrears_amount), months: coverage.arrears_months ?? 0 })}
                </Text>
              )}
              {coverage?.covered_since && (
                <Text style={styles.coverMeta}>
                  {t('coveredSince', { date: new Date(coverage.covered_since).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) })}
                </Text>
              )}
              {coverage?.household?.name && (
                <Text style={styles.coverMeta}>{t('householdLabel', { name: coverage.household.name })}</Text>
              )}
            </Card>

            {/* Dependants */}
            <SectionHeader label={t('dependantsLabel', { count: dependants.length })} />
            <Card style={styles.historyCard}>
              {dependants.length > 0 ? (
                dependants.map((d: any, index: number) => (
                  <View key={index} style={styles.historyItem}>
                    <View style={styles.historyLeft}>
                      <Text style={styles.historyTitle}>
                        {[d.first_name, d.last_name].filter(Boolean).join(' ') || t('dependantFallback')}
                      </Text>
                      <Text style={styles.historyDate}>{d.relationship || t('dependantFallback')}</Text>
                    </View>
                    <View style={[styles.chip, { backgroundColor: colors.mint }]}>
                      <Text style={styles.chipText}>{d.eligibility_status || t('eligible')}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <EmptyState
                  icon="heart-outline"
                  title={t('noDependants')}
                  description={t('noDependantsDesc')}
                  style={{ padding: 16 }}
                />
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 24 },
  summaryCard: { padding: 16, gap: 16 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryItem: { flex: 1 },
  summaryLabel: { color: c.muted, fontSize: 12, marginBottom: 4 },
  summaryValue: { color: c.ink, fontSize: 15, fontWeight: '700' },
  coverCard: { padding: 16, gap: 10 },
  coverTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  coverStatus: { fontSize: 16, fontWeight: '800' },
  coverReason: { fontSize: 13, color: c.muted, marginTop: 2 },
  coverMeta: { fontSize: 13, color: c.muted },
  historyCard: { padding: 16 },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  historyLeft: { flex: 1 },
  historyTitle: { fontSize: 15, fontWeight: '600', color: c.ink },
  historyDate: { fontSize: 13, color: c.muted, marginTop: 4 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  chipText: { color: c.green, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  errorText: { color: c.red, fontSize: 14, fontWeight: '700' },
}));
