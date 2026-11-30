import React, { useMemo } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import ContinueOnWebCard from '../../src/components/ContinueOnWebCard';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useChamaAssets, usePortfolioDashboard } from '../../src/features/assets/hooks';
import { ChamaAsset } from '../../src/features/assets/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const TYPE_LABELS: Record<string, I18nKey> = {
  business: 'typeBusiness',
  property: 'typeProperty',
  equipment: 'typeEquipment',
  other: 'typeAsset',
};

export default function AssetsScreen() {
  const { t } = useI18n();
  const { activeWorkspace, isOfficial } = useWorkspace();
  const assetsQuery = useChamaAssets();
  const dashboardQuery = usePortfolioDashboard(isOfficial);
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const assets = useMemo<ChamaAsset[]>(() => assetsQuery.data || [], [assetsQuery.data]);
  const summary = dashboardQuery.data?.summary;

  const refresh = () => {
    void assetsQuery.refetch();
    void dashboardQuery.refetch();
  };

  const webUrl = workspaceId
    ? `https://app.chamamanager.co.ke/workspace/${workspaceId}/assets`
    : '';

  const assetTypeLabel = (a: ChamaAsset) =>
    a.custom_asset_type_label || (TYPE_LABELS[a.asset_type || ''] ? t(TYPE_LABELS[a.asset_type || '']) : t('typeAsset'));

  return (
    <Screen>
      <ScreenHeader title={t('portfolioTitle')} subtitle={t('portfolioSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={assetsQuery.isRefetching} onRefresh={refresh} tintColor={colors.green} />}
      >
        {summary && (
          <Card style={styles.heroCard}>
            <View style={styles.heroRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroLabel}>{t('capitalInvested')}</Text>
                <Text style={styles.heroAmount}>{formatKes(summary.totalCapitalInvested)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.heroLabel}>{t('returned')}</Text>
                <Text style={[styles.heroAmount, { color: colors.positive }]}>
                  {formatKes(summary.totalCapitalReturned)}
                </Text>
              </View>
            </View>
            <View style={styles.heroMeta}>
              <Text style={styles.heroMetaText}>
                {t('assetsCount', { count: summary.totalAssetsCount })}
                {summary.businessesCount > 0 ? ` · ${t('businessesCount', { count: summary.businessesCount })}` : ''}
                {summary.propertiesCount > 0 ? ` · ${t('propertiesCount', { count: summary.propertiesCount })}` : ''}
              </Text>
              {summary.overallRoi !== 0 && (
                <Text style={[styles.heroMetaText, { color: summary.overallRoi >= 0 ? colors.positive : colors.red, fontWeight: '800' }]}>
                  ROI {summary.overallRoi > 0 ? '+' : ''}{summary.overallRoi}%
                </Text>
              )}
            </View>
          </Card>
        )}

        {assetsQuery.isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : assetsQuery.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('assetsLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={refresh}
          />
        ) : assets.length === 0 ? (
          <EmptyState
            icon="business-outline"
            title={t('noAssets')}
            description={t('noAssetsDesc')}
          />
        ) : (
          assets.map((a) => (
            <Card key={a._id} style={styles.rowCard}>
              <View style={styles.rowTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{a.name}</Text>
                  <Text style={styles.rowSub}>
                    {assetTypeLabel(a)}
                    {a.expected_monthly_income ? ` · ${t('expectedMo', { amount: formatKes(a.expected_monthly_income) })}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  {a.current_valuation?.amount != null && (
                    <Text style={styles.rowAmount}>{formatKes(a.current_valuation.amount)}</Text>
                  )}
                  <View style={[styles.chip, { backgroundColor: colors.green + '18' }]}>
                    <Text style={[styles.chipText, { color: colors.green }]}>{a.status}</Text>
                  </View>
                </View>
              </View>
            </Card>
          ))
        )}

        <ContinueOnWebCard
          title={t('assetMgmt')}
          description={t('assetMgmtDesc')}
          url={webUrl}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  heroCard: { gap: 10 },
  heroRow: { flexDirection: 'row' },
  heroLabel: { fontSize: 11, fontWeight: '800', color: c.muted, letterSpacing: 0.6 },
  heroAmount: { fontSize: 22, fontWeight: '800', color: c.ink, marginTop: 2 },
  heroMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroMetaText: { fontSize: 12, color: c.muted, fontWeight: '600' },
  rowCard: { gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start' },
  rowTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  rowAmount: { fontSize: 14, fontWeight: '800', color: c.ink },
  chip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  chipText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
}));
