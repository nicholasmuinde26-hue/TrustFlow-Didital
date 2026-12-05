import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { useMyCoverage } from '../../src/features/burial/hooks';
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

export default function MyCoverScreen() {
  const { t } = useI18n();
  const coverageQuery = useMyCoverage();
  const coverage = coverageQuery.data;
  const meta = coverage ? COVERAGE_META[coverage.status] || { key: 'statusPending' as I18nKey, color: colors.muted, icon: 'help-circle' as const } : null;

  const facts: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }[] = [];
  if (coverage?.covered_since && coverage.status === 'covered') {
    facts.push({
      icon: 'calendar-outline',
      label: t('coveredSince'),
      value: new Date(coverage.covered_since).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' }),
    });
  }
  if (coverage?.status === 'waiting_period' && coverage.days_remaining != null) {
    facts.push({ icon: 'time-outline', label: t('coverBegins'), value: t('coverBeginsIn', { days: coverage.days_remaining }) });
  }
  if ((coverage?.arrears_amount ?? 0) > 0) {
    facts.push({
      icon: 'alert-circle-outline',
      label: t('arrearsLabel'),
      value: t('arrearsOutstanding', { amount: formatKes(coverage!.arrears_amount), months: coverage!.arrears_months ?? 0 }),
    });
  }
  if (coverage?.household?.name) {
    facts.push({ icon: 'home-outline', label: t('householdLabelShort'), value: coverage.household.name });
  }
  if (coverage?.lapse_reason) {
    facts.push({ icon: 'information-circle-outline', label: t('coverNote'), value: coverage.lapse_reason });
  }

  return (
    <Screen>
      <ScreenHeader title={t('myCover')} subtitle={t('myCoverPageSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={coverageQuery.isRefetching} onRefresh={() => void coverageQuery.refetch()} tintColor={colors.green} />}
      >
        {coverageQuery.isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : coverageQuery.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('coverLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={() => void coverageQuery.refetch()}
          />
        ) : coverage && meta ? (
          <>
            <Card style={styles.coverCard}>
              <View style={styles.coverTop}>
                <Ionicons name={meta.icon} size={30} color={meta.color} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.coverStatus, { color: meta.color }]}>{t(meta.key)}</Text>
                  <Text style={styles.coverHint}>{t('myCoverHint')}</Text>
                </View>
              </View>
            </Card>

            {facts.length > 0 && (
              <Card style={styles.factsCard}>
                {facts.map((f, i) => (
                  <View key={i} style={[styles.factRow, i > 0 && styles.factDivider]}>
                    <Ionicons name={f.icon} size={16} color={colors.green} />
                    <Text style={styles.factLabel}>{f.label}</Text>
                    <Text style={styles.factValue} numberOfLines={2}>{f.value}</Text>
                  </View>
                ))}
              </Card>
            )}

            <Text style={styles.sectionLabel}>
              {t('coveredDependants')} ({coverage.dependants?.length ?? 0})
            </Text>
            {(coverage.dependants?.length ?? 0) === 0 ? (
              <Card style={styles.depEmpty}>
                <Text style={styles.depEmptyText}>{t('noDependants')}</Text>
              </Card>
            ) : (
              coverage.dependants!.map((d, i) => (
                <Card key={i} style={styles.depCard}>
                  <Ionicons name="heart" size={16} color={colors.red} />
                  <Text style={styles.depName}>
                    {[d.first_name, d.last_name].filter(Boolean).join(' ') || t('dependantFallback')}
                  </Text>
                  <Text style={styles.depRel}>{d.relationship || ''}</Text>
                </Card>
              ))
            )}

            <View style={styles.actions}>
              <Pressable style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.85 }]} onPress={() => router.push('/chama/beneficiaries' as any)} accessibilityRole="button">
                <Ionicons name="people-outline" size={17} color={colors.green} />
                <Text style={styles.actionBtnText}>{t('manageBeneficiaries')}</Text>
              </Pressable>
              <Pressable style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.85 }]} onPress={() => router.push('/chama/member-statement' as any)} accessibilityRole="button">
                <Ionicons name="document-text-outline" size={17} color={colors.green} />
                <Text style={styles.actionBtnText}>{t('viewFullStatement')}</Text>
              </Pressable>
            </View>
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

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  coverCard: { padding: 18, gap: 10 },
  coverTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  coverStatus: { fontSize: 20, fontWeight: '800' },
  coverHint: { fontSize: 12, color: c.muted, marginTop: 3 },
  factsCard: { paddingVertical: 4 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14 },
  factDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  factLabel: { flex: 1, fontSize: 13, fontWeight: '600', color: c.muted },
  factValue: { flex: 2, fontSize: 13, fontWeight: '700', color: c.ink, textAlign: 'right' },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  depEmpty: { padding: 16, alignItems: 'center' },
  depEmptyText: { fontSize: 13, color: c.muted, fontStyle: 'italic' },
  depCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  depName: { flex: 1, fontSize: 14, fontWeight: '700', color: c.ink },
  depRel: { fontSize: 12, color: c.muted, textTransform: 'capitalize' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    borderWidth: 1.5, borderColor: c.green, borderRadius: 14, paddingVertical: 12,
  },
  actionBtnText: { color: c.green, fontSize: 13, fontWeight: '800' },
}));
