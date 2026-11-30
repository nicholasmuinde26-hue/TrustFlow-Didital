import React from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useBusinessSummary } from '../features/business/hooks';
import { Title, colors, formatKes, Screen, themedSheet } from './ui';
import { SkeletonCard } from './Skeleton';
import EmptyState from './EmptyState';
import { useI18n } from '../i18n/LanguageContext';
import { useWalletVisibility } from '../features/finance/walletVisibility';
import { ThemeTokens } from '../theme/tokens';

// Money tab for business workspaces — trading cash position and the
// transaction feed. Contribution dues, member wallets and savings are
// chama concepts and intentionally absent here.
export default function BusinessMoneyScreen() {
  const { t } = useI18n();
  const summaryQuery = useBusinessSummary();
  const balanceHidden = !useWalletVisibility();
  const fmt = (n: number | string) => (balanceHidden ? '••••••' : formatKes(n));

  const summary = summaryQuery.data;
  const dash = summary?.dashboard;
  const cashIn = Number(dash?.cashIn ?? 0);
  const cashOut = Number(dash?.cashOut ?? 0);
  const netCash = Number(dash?.netCash ?? cashIn - cashOut);
  const availableCash = Number(dash?.availableCash ?? 0);

  const transactions = (summary?.recentTransactions?.length
    ? summary.recentTransactions
    : summary?.recentSales || []
  ).slice(0, 30);

  const go = async (route: string) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    router.push(route as any);
  };

  const stats = [
    { label: t('bizCashIn'), value: cashIn, route: '/business/dashboard' },
    { label: t('bizCashOut'), value: cashOut, route: '/business/dashboard' },
    { label: t('bizNetCash'), value: netCash, route: '/business/dashboard' },
    { label: t('bizAvailableCash'), value: availableCash, route: '/business/dashboard' },
  ];

  return (
    <Screen padBottom={false}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={summaryQuery.isRefetching}
            onRefresh={() => { void summaryQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        <Title eyebrow={t('myFinances')}>{t('moneyTitle')}</Title>

        {summaryQuery.isLoading ? (
          <SkeletonCard />
        ) : (
          <View style={styles.statGrid}>
            {stats.map((s) => (
              <Pressable
                key={s.label}
                style={({ pressed }) => [styles.statCard, pressed && styles.rowPressed]}
                onPress={() => go(s.route)}
                accessibilityRole="button"
              >
                <Text style={styles.statLabel}>{s.label}</Text>
                <Text style={styles.statValue}>{s.value !== 0 ? fmt(s.value) : '—'}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* Quick record actions */}
        <View style={styles.actionsRow}>
          <Pressable style={styles.actionBtn} onPress={() => go('/business/pos')}>
            <Ionicons name="cart-outline" size={18} color={colors.green} />
            <Text style={styles.actionLabel}>{t('bizPos')}</Text>
          </Pressable>
          <Pressable style={styles.actionBtn} onPress={() => go('/business/sales')}>
            <Ionicons name="cash-outline" size={18} color={colors.green} />
            <Text style={styles.actionLabel}>{t('bizRecordSale')}</Text>
          </Pressable>
          <Pressable style={styles.actionBtn} onPress={() => go('/business/expenses')}>
            <Ionicons name="remove-circle-outline" size={18} color={colors.green} />
            <Text style={styles.actionLabel}>{t('bizRecordExpense')}</Text>
          </Pressable>
        </View>

        {/* Transaction feed */}
        <Text style={styles.sectionLabel}>{t('bizMoneyFeed')}</Text>
        {transactions.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title={t('bizNoTransactions')}
            description={t('bizNoTransactionsDesc')}
          />
        ) : (
          <View style={styles.listCard}>
            {transactions.map((tx: any, idx: number) => {
              const incoming = tx.direction === 'cash_in' || tx.type === 'sale';
              const amount = Number(tx.amount ?? 0);
              return (
                <View key={tx._id || tx.id || idx}>
                  <View style={styles.txRow}>
                    <View style={[styles.txIcon, incoming ? styles.txIconIn : styles.txIconOut]}>
                      <Ionicons
                        name={incoming ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'}
                        size={18}
                        color={incoming ? colors.green : colors.orange}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.txTitle} numberOfLines={1}>
                        {tx.description || tx.customer_name || (incoming ? t('bizSaleFallback') : t('bizExpenseFallback'))}
                      </Text>
                      <Text style={styles.txSub} numberOfLines={1}>
                        {[
                          tx.createdAt ? new Date(tx.createdAt).toLocaleDateString('en-KE') : '',
                          tx.payment_channel || tx.type,
                        ].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={[styles.txAmount, { color: incoming ? colors.green : colors.ink }]}>
                      {incoming ? '+' : '−'}{fmt(Math.abs(amount))}
                    </Text>
                  </View>
                  {idx < transactions.length - 1 && <View style={styles.divider} />}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 32 },
  statGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 10,
  },
  statCard: {
    flexGrow: 1, flexBasis: '47%',
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    padding: 14, gap: 4, minHeight: 76,
    justifyContent: 'center',
  },
  statLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 0.6, textTransform: 'uppercase',
  },
  statValue: { color: c.ink, fontSize: 16, fontWeight: '900' },
  rowPressed: { backgroundColor: c.paper },
  actionsRow: { flexDirection: 'row', gap: 10 },
  actionBtn: {
    flex: 1, alignItems: 'center', gap: 8,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    paddingVertical: 14, paddingHorizontal: 4,
  },
  actionLabel: { color: c.ink, fontSize: 12, fontWeight: '800' },
  sectionLabel: { color: c.muted, fontSize: 12, letterSpacing: 1, fontWeight: '800' },
  listCard: {
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line, overflow: 'hidden',
  },
  txRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 13, paddingHorizontal: 16, minHeight: 60,
  },
  txIcon: {
    width: 38, height: 38, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  txIconIn: { backgroundColor: c.mint },
  txIconOut: { backgroundColor: `${c.orange}15` },
  txTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  txSub: { color: c.muted, fontSize: 11, marginTop: 2 },
  txAmount: { fontSize: 14, fontWeight: '900' },
  divider: { height: 1, backgroundColor: c.line, marginLeft: 66 },
}));
