import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, formatKes, themedSheet } from '../../../components/ui';
import { SectionHeader } from '../../../components/kit';
import { useMyFinanceSummary, MonthlyPoint } from '../hooks';
import { useI18n } from '../../../i18n/LanguageContext';
import { ThemeTokens } from '../../../theme/tokens';

const BAR_MAX = 72;

// Last-6-months contributions vs savings — plain Views, no chart lib.
// Data comes from /finance/summary/me (member-scoped, zero-filled).
export default function MonthlyInsightsCard() {
  const { t } = useI18n();
  const summary = useMyFinanceSummary();
  const monthly: MonthlyPoint[] = Array.isArray(summary.data?.my_monthly) ? summary.data.my_monthly : [];

  if (summary.isLoading) return null;
  const hasData = monthly.some((m) => m.contributions > 0 || m.savings > 0);
  const max = Math.max(1, ...monthly.map((m) => Math.max(m.contributions, m.savings)));
  const latest = monthly[monthly.length - 1];

  return (
    <View style={{ gap: 8 }}>
      <SectionHeader title={t('monthlyInsights')} />
      <Card style={styles.card}>
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#0F7A2A' }]} />
            <Text style={styles.legendText}>{t('insightsContributions')}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#0B6B63' }]} />
            <Text style={styles.legendText}>{t('insightsSavings')}</Text>
          </View>
          {latest ? (
            <Text style={styles.legendTotal} numberOfLines={1}>
              {formatKes(latest.contributions + latest.savings)}
            </Text>
          ) : null}
        </View>

        {!hasData ? (
          <Text style={styles.empty}>{t('insightsEmpty')}</Text>
        ) : (
          <View style={styles.chart}>
            {monthly.map((m) => {
              const cH = Math.max(3, Math.round((m.contributions / max) * BAR_MAX));
              const sH = Math.max(3, Math.round((m.savings / max) * BAR_MAX));
              const empty = m.contributions === 0 && m.savings === 0;
              return (
                <View key={m.month} style={styles.col}>
                  <View style={styles.bars}>
                    <View style={[styles.bar, { height: cH, backgroundColor: empty ? '#E8F0EA' : '#0F7A2A' }]} />
                    <View style={[styles.bar, { height: sH, backgroundColor: empty ? '#E8F0EA' : '#0B6B63' }]} />
                  </View>
                  <Text style={styles.monthLabel}>{m.label}</Text>
                </View>
              );
            })}
          </View>
        )}
      </Card>
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  card: { padding: 16, gap: 14 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 11, fontWeight: '700', color: '#4F6455' },
  legendTotal: { marginLeft: 'auto', fontSize: 13, fontWeight: '800', color: c.ink, fontVariant: ['tabular-nums'] },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: BAR_MAX + 22 },
  col: { flex: 1, alignItems: 'center', gap: 6 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: BAR_MAX, justifyContent: 'flex-end' },
  bar: { width: 9, borderRadius: 4 },
  monthLabel: { fontSize: 10, fontWeight: '700', color: '#4F6455' },
  empty: { fontSize: 13, color: '#4F6455', textAlign: 'center', paddingVertical: 16 },
}));
