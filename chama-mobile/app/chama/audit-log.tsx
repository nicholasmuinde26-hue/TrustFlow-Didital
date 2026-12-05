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
import { useQuery } from '@tanstack/react-query';
import ScreenHeader from '../../src/components/ScreenHeader';
import EmptyState from '../../src/components/EmptyState';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import { auditApi } from '../../src/features/audit/api';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

const PAGE_SIZE = 25;

function actorName(log: any): string {
  const u = log?.actorUserId;
  if (u && typeof u === 'object') return u.name || u.phone || u.email || '';
  if (log?.isSystemGenerated) return 'System';
  return '';
}

function actionLabel(log: any): string {
  return String(log?.action || 'ACTION').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function logDate(log: any): string {
  const raw = log?.createdAt || log?.created_at;
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function metaSummary(log: any): string {
  const m = log?.metadata;
  if (!m) return '';
  if (typeof m === 'string') return m;
  const parts: string[] = [];
  for (const key of ['description', 'reason', 'note', 'summary', 'name']) {
    if (m[key]) parts.push(String(m[key]));
  }
  return parts.join(' — ');
}

export default function AuditLogScreen() {
  const { t } = useI18n();
  const { activeWorkspace, isOfficial } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['chama-audit-logs', workspaceId, page],
    enabled: Boolean(workspaceId && isOfficial),
    queryFn: () => auditApi.getAuditLogs(workspaceId!, { page, limit: PAGE_SIZE }),
    staleTime: 30_000,
  });

  const logs = useMemo<any[]>(() => query.data?.logs || [], [query.data]);
  const pagination = query.data?.pagination || {};
  const totalPages = Number(pagination?.totalPages || pagination?.pages || 1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) =>
      [actionLabel(l), actorName(l), l?.resourceType, metaSummary(l)]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [logs, search]);

  return (
    <Screen>
      <ScreenHeader title={t('auditLogTitle')} subtitle={t('auditLogSub')} />

      {!isOfficial ? (
        <EmptyState icon="lock-closed-outline" title={t('auditOfficialOnly')} description={t('auditOfficialOnlyDesc')} />
      ) : (
        <>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              placeholder={t('auditSearchPh')}
              placeholderTextColor="#98a8a0"
              value={search}
              onChangeText={setSearch}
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
              <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.green} />
            }
          >
            {query.isLoading ? (
              <>
                <LoadingSkeleton />
                <LoadingSkeleton />
                <LoadingSkeleton />
              </>
            ) : query.isError ? (
              <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void query.refetch()} />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon="document-text-outline"
                title={search ? t('noMatches') : t('auditEmpty')}
                description={search ? t('noMatchesDesc') : t('auditEmptyDesc')}
              />
            ) : (
              <>
                {filtered.map((log, i) => (
                  <Card key={log?._id || i} style={styles.rowCard}>
                    <View style={styles.iconWrap}>
                      <Ionicons name={log?.isSystemGenerated ? 'hardware-chip-outline' : 'person-outline'} size={16} color={colors.green} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{actionLabel(log)}</Text>
                      <Text style={styles.rowSub} numberOfLines={2}>
                        {[actorName(log) || t('systemActor'), log?.resourceType, metaSummary(log)].filter(Boolean).join(' · ')}
                      </Text>
                      <Text style={styles.rowDate}>{logDate(log)}</Text>
                    </View>
                  </Card>
                ))}

                {totalPages > 1 && (
                  <View style={styles.pager}>
                    <Pressable
                      style={[styles.pagerBtn, page <= 1 && styles.pagerBtnDisabled]}
                      onPress={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      accessibilityRole="button"
                    >
                      <Ionicons name="chevron-back" size={16} color={colors.ink} />
                    </Pressable>
                    <Text style={styles.pagerText}>{page} / {totalPages}</Text>
                    <Pressable
                      style={[styles.pagerBtn, page >= totalPages && styles.pagerBtnDisabled]}
                      onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      accessibilityRole="button"
                    >
                      <Ionicons name="chevron-forward" size={16} color={colors.ink} />
                    </Pressable>
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </>
      )}
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 12,
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 12, backgroundColor: c.white,
  },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: c.ink },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40, gap: 10 },
  rowCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14 },
  iconWrap: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center', marginTop: 2,
  },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  rowSub: { fontSize: 11, color: c.muted, marginTop: 3, textTransform: 'capitalize' },
  rowDate: { fontSize: 10, color: c.muted, marginTop: 4, fontWeight: '600' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 6 },
  pagerBtn: {
    width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: c.line,
    backgroundColor: c.white, alignItems: 'center', justifyContent: 'center',
  },
  pagerBtnDisabled: { opacity: 0.4 },
  pagerText: { fontSize: 13, fontWeight: '700', color: c.muted },
}));
