import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import { useFinanceTransactions } from '../src/features/finance/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const PAGE_SIZE = 30;

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  completed: { bg: '#E7F6EC', fg: '#15803D' },
  pending: { bg: '#FFF4E0', fg: '#B45309' },
  processing: { bg: '#FFF4E0', fg: '#B45309' },
  failed: { bg: '#FDECEC', fg: '#B91C1C' },
  reversed: { bg: '#F1F5F9', fg: '#64748B' },
  cancelled: { bg: '#F1F5F9', fg: '#64748B' },
};

function txDescription(tx: any): string {
  return tx?.description || tx?.reference || tx?.transaction_type?.replace(/_/g, ' ') || 'Transaction';
}

function txDate(tx: any): string {
  const raw = tx?.created_at || tx?.createdAt || tx?.transaction_date;
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function txAmount(tx: any): { value: number; direction: 'in' | 'out' | 'neutral' } {
  const raw = tx?.amount ?? tx?.total ?? tx?.value;
  const n = Number(raw || 0);
  const type = String(tx?.transaction_type || '').toLowerCase();
  const directionField = String(tx?.direction || tx?.entry_type || '').toLowerCase();
  if (directionField === 'credit' || directionField === 'in' || /deposit|repayment|contribution|income|receipt/.test(type)) {
    return { value: Math.abs(n), direction: 'in' };
  }
  if (directionField === 'debit' || directionField === 'out' || /withdraw|payout|disbursement|expense|payment|fine|fee|shareout|repay/.test(type)) {
    return { value: Math.abs(n), direction: 'out' };
  }
  return { value: Math.abs(n), direction: 'neutral' };
}

export default function TransactionsScreen() {
  const { t } = useI18n();
  const { isOfficial, membershipId } = useWorkspace();
  const [view, setView] = useState<'mine' | 'chama'>(isOfficial ? 'chama' : 'mine');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const { data, isLoading, isRefetching, refetch, isError } = useFinanceTransactions(view, 'chama');

  const transactions = useMemo<any[]>(() => data?.transactions || [], [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter((tx) =>
      [txDescription(tx), tx?.reference, tx?.transaction_type, tx?.member_name, tx?.participant_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [transactions, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <Screen>
      <ScreenHeader title={t('transactionsTitle')} subtitle={t('transactionsSub')} />

      {membershipId && (
        <View style={styles.viewRow}>
          {(['mine', 'chama'] as const).map((v) => (
            <Pressable
              key={v}
              style={[styles.viewChip, view === v && styles.viewChipActive]}
              onPress={() => { setView(v); setPage(0); }}
              accessibilityRole="button"
            >
              <Text style={[styles.viewChipText, view === v && styles.viewChipTextActive]}>
                {v === 'mine' ? t('txViewMine') : t('txViewChama')}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('txSearchPh')}
          placeholderTextColor="#98a8a0"
          value={search}
          onChangeText={(v) => { setSearch(v); setPage(0); }}
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityRole="button">
            <Ionicons name="close-circle" size={16} color={colors.muted} />
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.green} />
        }
      >
        {isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void refetch()} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title={search ? t('noMatches') : t('txEmpty')}
            description={search ? t('noMatchesDesc') : t('txEmptyDesc')}
          />
        ) : (
          <>
            {visible.map((tx) => {
              const { value, direction } = txAmount(tx);
              const status = String(tx?.status || '').toLowerCase();
              const tone = STATUS_TONE[status] || STATUS_TONE.pending;
              const member = tx?.member_name || tx?.participant_name;
              return (
                <Card key={tx?._id || tx?.id} style={styles.rowCard}>
                  <View style={styles.iconWrap}>
                    <Ionicons
                      name={direction === 'in' ? 'arrow-down-circle' : direction === 'out' ? 'arrow-up-circle' : 'ellipse'}
                      size={20}
                      color={direction === 'in' ? colors.green : direction === 'out' ? colors.red : colors.muted}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{txDescription(tx)}</Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {[tx?.transaction_type?.replace(/_/g, ' '), member, txDate(tx)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={[styles.amount, { color: direction === 'in' ? colors.green : direction === 'out' ? colors.red : colors.ink }]}>
                      {direction === 'in' ? '+' : direction === 'out' ? '−' : ''}{formatKes(value)}
                    </Text>
                    {status && status !== 'completed' && (
                      <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
                        <Text style={[styles.statusText, { color: tone.fg }]}>{status}</Text>
                      </View>
                    )}
                  </View>
                </Card>
              );
            })}

            {filtered.length > PAGE_SIZE && (
              <View style={styles.pager}>
                <Pressable
                  style={[styles.pagerBtn, safePage === 0 && styles.pagerBtnDisabled]}
                  onPress={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={safePage === 0}
                  accessibilityRole="button"
                >
                  <Ionicons name="chevron-back" size={16} color={colors.ink} />
                </Pressable>
                <Text style={styles.pagerText}>{safePage + 1} / {pageCount}</Text>
                <Pressable
                  style={[styles.pagerBtn, safePage >= pageCount - 1 && styles.pagerBtnDisabled]}
                  onPress={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  disabled={safePage >= pageCount - 1}
                  accessibilityRole="button"
                >
                  <Ionicons name="chevron-forward" size={16} color={colors.ink} />
                </Pressable>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  viewRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 10 },
  viewChip: {
    flex: 1, paddingVertical: 9, borderRadius: 100, alignItems: 'center',
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  viewChipActive: { borderColor: c.green, backgroundColor: c.mint },
  viewChipText: { fontSize: 13, fontWeight: '700', color: c.ink },
  viewChipTextActive: { color: c.green },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 12,
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 12, backgroundColor: c.white,
  },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: c.ink },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40, gap: 10 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  iconWrap: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  amount: { fontSize: 14, fontWeight: '800' },
  statusChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 100 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 6 },
  pagerBtn: {
    width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: c.line,
    backgroundColor: c.white, alignItems: 'center', justifyContent: 'center',
  },
  pagerBtnDisabled: { opacity: 0.4 },
  pagerText: { fontSize: 13, fontWeight: '700', color: c.muted },
}));
