import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useWallet } from '../src/features/finance/hooks';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import PdfShareButton from '../src/components/PdfShareButton';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { I18nKey } from '../src/constants/i18n';
import { useWalletVisibility, walletActivity } from '../src/features/finance/walletVisibility';
import LedgerBadge from '../src/features/audit/components/LedgerBadge';
import { usePreventScreenCaptureSafe } from '../src/hooks/usePreventScreenCaptureSafe';
import { ThemeTokens } from '../src/theme/tokens';

type WalletEntry = {
  _id: string;
  type?: 'deposit' | 'withdrawal' | 'disbursement' | string;
  amount?: number;
  status?: 'pending' | 'completed' | 'failed' | string;
  source_type?: string | null;
  phone_number?: string | null;
  external_reference?: string | null;
  failure_reason?: string | null;
  createdAt?: string;
  completed_at?: string | null;
};

const TYPE_META: Record<string, { labelKey: I18nKey; icon: string; positive: boolean }> = {
  deposit: { labelKey: 'txTopUp', icon: 'arrow-down-circle-outline', positive: true },
  withdrawal: { labelKey: 'txWithdrawal', icon: 'arrow-up-circle-outline', positive: false },
  disbursement: { labelKey: 'txPayout', icon: 'cash-outline', positive: false },
  payment: { labelKey: 'txPayment', icon: 'cart-outline', positive: false },
};
const FALLBACK_META = { labelKey: 'txFallback' as I18nKey, icon: 'swap-horizontal-outline', positive: true };

const FILTERS: { key: 'all' | 'deposit' | 'withdrawal' | 'disbursement' | 'payment'; labelKey: I18nKey }[] = [
  { key: 'all', labelKey: 'filterAll' },
  { key: 'deposit', labelKey: 'txTopUp' },
  { key: 'withdrawal', labelKey: 'txWithdrawal' },
  { key: 'disbursement', labelKey: 'txPayout' },
  { key: 'payment', labelKey: 'txPayment' },
];

function formatDateTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) +
    ' · ' + date.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
}

export default function StatementsScreen() {
  const { t } = useI18n();
  usePreventScreenCaptureSafe('statements');
  const { activeWorkspace, type } = useWorkspace();
  const { data: walletData, isLoading, isRefetching, refetch } = useWallet();
  const balanceHidden = !useWalletVisibility();
  const [filter, setFilter] = useState<'all' | 'deposit' | 'withdrawal' | 'disbursement' | 'payment'>('all');

  const entries = useMemo<WalletEntry[]>(() => {
    const list = walletData?.member_wallet?.entries;
    return Array.isArray(list) ? list : [];
  }, [walletData]);

  const filtered = useMemo(
    () => (filter === 'all' ? entries : entries.filter((e) => e.type === filter)),
    [entries, filter]
  );

  const balance = walletData?.member_wallet?.available_balance ?? walletData?.member_wallet?.balance ?? 0;
  const fmt = (n: number) => (balanceHidden ? '••••••' : formatKes(n));

  const shareLines = useMemo(() => {
    const rows = filtered.slice(0, 50).map((entry) => {
      const meta = TYPE_META[entry.type || ''] || FALLBACK_META;
      const amount = Number(entry.amount || 0);
      const sign = meta.positive ? '+' : '−';
      return `${formatDateTime(entry.createdAt)} · ${t(meta.labelKey)} · ${sign}${formatKes(Math.abs(amount))} · ${entry.status || ''}`;
    });
    return [
      `Workspace: ${activeWorkspace?.name || '—'}`,
      `Balance: ${fmt(balance)}`,
      `Generated: ${new Date().toLocaleString('en-KE')}`,
      '',
      ...rows,
      '',
      '— via VeriCircle',
    ];
  }, [filtered, balance, balanceHidden, activeWorkspace?.name, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // Burial chamas have no wallet ledger — their statement is the member statement.
  if (type === 'burial-chama') {
    return <Redirect href="/chama/member-statement" />;
  }

  return (
    <Screen>
      <ScreenHeader title={t('svcStatements')} subtitle={t('stmtSub')} assistant />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onTouchStart={walletActivity}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => { refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {/* Balance summary */}
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>{t('currentBalance')}</Text>
          <Text style={styles.summaryAmount}>{fmt(balance)}</Text>
        </Card>

        {/* Audit-chain status — glanceable pill, technical detail one tap down */}
        <LedgerBadge />

        {/* Type filters */}
        <View style={styles.filterRow}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setFilter(f.key)}
                accessibilityRole="button"
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(f.labelKey)}</Text>
              </Pressable>
            );
          })}
        </View>

        {entries.length > 0 && (
          <PdfShareButton
            title={t('svcStatements')}
            lines={shareLines}
          />
        )}

        {isLoading ? (
          <Card><LoadingSkeleton width="100%" height={200} /></Card>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="document-text-outline"
            title={t('noTransactions')}
            description={t('noTransactionsDesc')}
          />
        ) : (
          <View style={styles.listCard}>
            {filtered.map((entry, idx) => {
              const meta = TYPE_META[entry.type || ''] || FALLBACK_META;
              const amount = Number(entry.amount || 0);
              const isPending = entry.status === 'pending';
              const isFailed = entry.status === 'failed';
              const signed = meta.positive ? amount : -amount;
              const subtitle = [
                entry.phone_number,
                entry.external_reference,
                entry.failure_reason,
              ].filter(Boolean).join(' · ');
              return (
                <View key={entry._id}>
                  <View style={styles.row}>
                    <View style={[styles.iconWrap, isFailed && styles.iconWrapFailed]}>
                      <Ionicons
                        name={meta.icon as any}
                        size={18}
                        color={isFailed ? colors.red : meta.positive ? colors.green : colors.orange}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{t(meta.labelKey)}</Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {[formatDateTime(entry.createdAt), subtitle].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <Text style={[styles.rowAmount, isFailed && styles.rowAmountFailed]}>
                        {isFailed || balanceHidden
                          ? fmt(amount)
                          : `${signed > 0 ? '+' : '−'}${formatKes(Math.abs(signed))}`}
                      </Text>
                      {isPending ? <Text style={styles.rowStatusPending}>{t('statusPending')}</Text> : null}
                      {isFailed ? <Text style={styles.rowStatusFailed}>{t('statusFailed')}</Text> : null}
                    </View>
                  </View>
                  {idx < filtered.length - 1 && <View style={styles.divider} />}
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
  content: { gap: 16, paddingBottom: 36 },
  summaryCard: { alignItems: 'center', paddingVertical: 20, gap: 4 },
  summaryLabel: {
    color: '#4F6455',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  summaryAmount: { color: c.ink, fontSize: 28, fontWeight: '900' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 100,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: '#E8F0EA',
  },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 12, fontWeight: '700', color: '#4F6455' },
  chipTextActive: { color: c.white },
  listCard: {
    backgroundColor: c.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E8F0EA',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    minHeight: 60,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapFailed: { backgroundColor: `${c.red}15` },
  rowTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  rowSub: { color: '#4F6455', fontSize: 11, marginTop: 2 },
  rowAmount: { color: c.ink, fontSize: 14, fontWeight: '900' },
  rowAmountFailed: { color: c.red },
  rowStatusPending: { color: c.orange, fontSize: 10, fontWeight: '800' },
  rowStatusFailed: { color: c.red, fontSize: 10, fontWeight: '800' },
  divider: { height: 1, backgroundColor: '#E8F0EA', marginLeft: 66 },
}));
