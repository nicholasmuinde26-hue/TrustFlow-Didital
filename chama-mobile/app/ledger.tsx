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
import { useLedger } from '../src/features/finance/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const PAGE_SIZE = 25;
type Scope = 'all' | 'chama' | 'income' | 'business';

function entryDescription(entry: any): string {
  return (
    entry?.transaction_id?.description ||
    entry?.description ||
    entry?.transaction_id?.reference ||
    entry?.account_id?.name ||
    '—'
  );
}

function entryDate(entry: any): string {
  const raw = entry?.posted_at || entry?.createdAt;
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function LedgerScreen() {
  const { t } = useI18n();
  const { type } = useWorkspace();
  const [scope, setScope] = useState<Scope>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const { data, isLoading, isRefetching, refetch, isError } = useLedger(scope);

  const entries = useMemo<any[]>(() => (Array.isArray(data) ? data : []), [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) =>
      [entryDescription(e), e?.account_id?.name, e?.account_id?.account_code, e?.transaction_id?.transaction_type]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [entries, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  // Only offer fund tabs that can exist for this workspace type.
  const scopeTabs = useMemo(() => {
    if (type === 'business') return ['all', 'business'] as Scope[];
    if (type === 'group') return ['all', 'chama'] as Scope[];
    return ['all', 'chama', 'income', 'business'] as Scope[];
  }, [type]);

  return (
    <Screen>
      <ScreenHeader title={t('ledgerTitle')} subtitle={t('ledgerDesc')} />

      <View style={styles.scopeRow}>
        {scopeTabs.map((s) => (
          <Pressable
            key={s}
            style={[styles.scopeChip, scope === s && styles.scopeChipActive]}
            onPress={() => { setScope(s); setPage(0); }}
            accessibilityRole="button"
          >
            <Text style={[styles.scopeChipText, scope === s && styles.scopeChipTextActive]}>
              {s === 'all' ? t('scopeAll') : s === 'chama' ? t('scopeChama') : s === 'income' ? t('scopeIncome') : t('scopeBusiness')}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('ledgerSearchPh')}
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
            icon="book-outline"
            title={search ? t('noMatches') : t('ledgerEmpty')}
            description={search ? t('noMatchesDesc') : t('ledgerEmptyDesc')}
          />
        ) : (
          <>
            <Card style={styles.tableCard}>
              <View style={styles.tableHead}>
                <Text style={[styles.th, { flex: 2 }]}>{t('ledgerColEntry')}</Text>
                <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>{t('ledgerColDebit')}</Text>
                <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>{t('ledgerColCredit')}</Text>
              </View>
              {visible.map((entry, i) => {
                const isDebit = entry?.entry_type === 'debit';
                const amount = Number(entry?.amount || 0);
                return (
                  <View key={entry?._id || i} style={[styles.row, i < visible.length - 1 && styles.rowBorder]}>
                    <View style={{ flex: 2 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{entryDescription(entry)}</Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {[entry?.account_id?.name, entryDate(entry)].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={[styles.amount, { flex: 1, textAlign: 'right', color: isDebit ? colors.red : colors.muted }]}>
                      {isDebit ? formatKes(amount) : ''}
                    </Text>
                    <Text style={[styles.amount, { flex: 1, textAlign: 'right', color: !isDebit ? colors.green : colors.muted }]}>
                      {!isDebit ? formatKes(amount) : ''}
                    </Text>
                  </View>
                );
              })}
            </Card>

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
            <Text style={styles.footnote}>{t('ledgerFootnote', { count: String(filtered.length) })}</Text>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  scopeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 10, flexWrap: 'wrap' },
  scopeChip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  scopeChipActive: { borderColor: c.green, backgroundColor: c.mint },
  scopeChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  scopeChipTextActive: { color: c.green },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 12,
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 12, backgroundColor: c.white,
  },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: c.ink },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40 },
  tableCard: { padding: 0, overflow: 'hidden' },
  tableHead: {
    flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: c.mint, borderBottomWidth: 1, borderBottomColor: c.line,
  },
  th: { fontSize: 11, fontWeight: '800', color: c.green, textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center' },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: c.line },
  rowTitle: { fontSize: 13, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  amount: { fontSize: 12, fontWeight: '700' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 14 },
  pagerBtn: {
    width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: c.line,
    backgroundColor: c.white, alignItems: 'center', justifyContent: 'center',
  },
  pagerBtnDisabled: { opacity: 0.4 },
  pagerText: { fontSize: 13, fontWeight: '700', color: c.muted },
  footnote: { textAlign: 'center', fontSize: 11, color: c.muted, marginTop: 12 },
}));
