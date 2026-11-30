import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import ContinueOnWebCard from '../../src/components/ContinueOnWebCard';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { useBusinessSummary } from '../../src/features/business/hooks';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function BusinessDashboardScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const summaryQuery = useBusinessSummary();
  const summary = summaryQuery.data;
  const dash = summary?.dashboard;
  const maxChart = Math.max(1, ...(summary?.salesChart || []).map((m) => Math.max(m.sales, m.expenses)));

  return (
    <Screen>
      <ScreenHeader title={t('bizDashboard')} subtitle={activeWorkspace?.name} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={summaryQuery.isRefetching} onRefresh={() => { void summaryQuery.refetch(); }} tintColor={colors.green} />
        }
      >
        {summaryQuery.isLoading ? (
          <LoadingSkeleton />
        ) : !summary ? (
          <EmptyState icon="storefront-outline" title={t('bizNoSummary')} description={t('tryAgain')} />
        ) : (
          <>
            <View style={styles.statGrid}>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>{t('bizCashIn')}</Text>
                <Text style={styles.statValue}>{formatKes(dash?.cashIn)}</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>{t('bizCashOut')}</Text>
                <Text style={styles.statValue}>{formatKes(dash?.cashOut)}</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>{t('bizNetCash')}</Text>
                <Text style={[styles.statValue, { color: colors.green }]}>{formatKes(dash?.netCash)}</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>{t('bizAvailableCash')}</Text>
                <Text style={styles.statValue}>{formatKes(dash?.availableCash)}</Text>
              </Card>
            </View>

            {(summary.accounts || []).length > 0 && (
              <Card style={styles.section}>
                <Text style={styles.sectionTitle}>{t('bizAccounts')}</Text>
                {summary.accounts.map((acc, i) => (
                  <View key={`${acc.code}-${i}`} style={styles.accountRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.accountName}>{acc.name}</Text>
                      <Text style={styles.accountMeta}>{acc.channel}</Text>
                    </View>
                    <Text style={styles.accountBalance}>{formatKes(acc.balance)}</Text>
                  </View>
                ))}
              </Card>
            )}

            {(summary.salesChart || []).length > 0 && (
              <Card style={styles.section}>
                <Text style={styles.sectionTitle}>{t('bizSalesTrend')}</Text>
                <View style={styles.chart}>
                  {summary.salesChart.map((m) => (
                    <View key={m.month} style={styles.chartCol}>
                      <View style={styles.chartBars}>
                        <View style={[styles.bar, styles.barSales, { height: Math.max(4, (m.sales / maxChart) * 64) }]} />
                        <View style={[styles.bar, styles.barExpense, { height: Math.max(4, (m.expenses / maxChart) * 64) }]} />
                      </View>
                      <Text style={styles.chartLabel}>{m.month}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.legend}>
                  <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: colors.green }]} /><Text style={styles.legendText}>{t('bizSales')}</Text></View>
                  <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: '#dc2626' }]} /><Text style={styles.legendText}>{t('bizExpenses')}</Text></View>
                </View>
              </Card>
            )}

            {(summary.recentSales || []).length > 0 && (
              <Card style={styles.section}>
                <Text style={styles.sectionTitle}>{t('bizRecentSales')}</Text>
                {summary.recentSales.slice(0, 5).map((tx: any) => (
                  <View key={tx._id} style={styles.txRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.txDesc} numberOfLines={1}>{tx.description || tx.customer_name || t('bizSale')}</Text>
                      <Text style={styles.txMeta}>{tx.createdAt ? new Date(tx.createdAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) : ''}</Text>
                    </View>
                    <Text style={styles.txAmount}>{formatKes(tx.amount)}</Text>
                  </View>
                ))}
              </Card>
            )}

            <ContinueOnWebCard
              title={t('bizWebToolsTitle')}
              description={t('bizWebToolsDesc')}
              url={`https://app.chamamanager.co.ke/workspace/${activeWorkspace?._id || activeWorkspace?.id}/business`}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flexBasis: '47%', flexGrow: 1, padding: 14, gap: 4 },
  statLabel: { fontSize: 11, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  statValue: { fontSize: 17, fontWeight: '800', color: c.ink },
  section: { padding: 16, gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  accountName: { fontSize: 14, fontWeight: '700', color: c.ink },
  accountMeta: { fontSize: 12, color: c.muted, textTransform: 'capitalize' },
  accountBalance: { fontSize: 14, fontWeight: '800', color: c.ink },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 90 },
  chartCol: { flex: 1, alignItems: 'center', gap: 4 },
  chartBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 64 },
  bar: { width: 10, borderRadius: 4 },
  barSales: { backgroundColor: colors.green },
  barExpense: { backgroundColor: '#dc2626' },
  chartLabel: { fontSize: 10, color: c.muted, fontWeight: '600' },
  legend: { flexDirection: 'row', gap: 16, marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 12, color: c.muted, fontWeight: '600' },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  txDesc: { fontSize: 14, fontWeight: '600', color: c.ink },
  txMeta: { fontSize: 11, color: c.muted, marginTop: 2 },
  txAmount: { fontSize: 14, fontWeight: '800', color: c.ink },
}));
