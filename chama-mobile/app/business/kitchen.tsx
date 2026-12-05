import React, { useMemo } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import EmptyState from '../../src/components/EmptyState';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Screen, themedSheet } from '../../src/components/ui';
import { useBusinessExtrasActions, useBusinessSales } from '../../src/features/business/hooks';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

function orderTime(sale: any): string {
  const raw = sale?.created_at || sale?.createdAt || sale?.transaction_date;
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
}

export default function KitchenScreen() {
  const { t } = useI18n();
  const { data: sales, isLoading, isRefetching, refetch, isError } = useBusinessSales();
  const actions = useBusinessExtrasActions();

  const tickets = useMemo(() => {
    const list = Array.isArray(sales) ? sales : [];
    return list
      .filter((s: any) => (s.type === 'sale' || s.transaction_type === 'sale') && String(s.status || 'completed') === 'completed')
      .map((s: any) => ({ ...s, __kitchen: s.kitchen_status || 'queued' }))
      .filter((s: any) => s.__kitchen === 'queued' || s.__kitchen === 'ready')
      .sort((a: any, b: any) => String(a.__kitchen === 'ready').localeCompare(String(b.__kitchen === 'ready')));
  }, [sales]);

  const queued = tickets.filter((s: any) => s.__kitchen === 'queued');
  const ready = tickets.filter((s: any) => s.__kitchen === 'ready');

  const markReady = (id: string) =>
    void actions.kitchenStatus
      .mutateAsync({ transactionId: id, status: 'ready' })
      .catch(() => undefined);

  const Ticket = ({ sale }: { sale: any }) => (
    <Card style={styles.card}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>
          {sale.receipt_number || sale.reference || sale.description || t('kitchenOrder')}
        </Text>
        <Text style={styles.sub}>
          {[orderTime(sale), sale.customer_name, formatKes(Number(sale.total || sale.amount || 0))].filter(Boolean).join(' · ')}
        </Text>
        {(sale.items || []).length > 0 && (
          <Text style={styles.items} numberOfLines={2}>
            {(sale.items || []).map((i: any) => `${i.qty || 1}× ${i.name || i.item_name || ''}`).join(', ')}
          </Text>
        )}
      </View>
      {sale.__kitchen === 'queued' ? (
        <Pressable style={({ pressed }) => [styles.readyBtn, pressed && { opacity: 0.85 }]} onPress={() => markReady(String(sale._id || sale.id))} accessibilityRole="button">
          <Ionicons name="checkmark-circle" size={16} color="#fff" />
          <Text style={styles.readyBtnText}>{t('markReady')}</Text>
        </Pressable>
      ) : (
        <View style={styles.readyBadge}>
          <Ionicons name="checkmark-done" size={14} color="#15803D" />
          <Text style={styles.readyBadgeText}>{t('readyLabel')}</Text>
        </View>
      )}
    </Card>
  );

  return (
    <Screen>
      <ScreenHeader title={t('kitchenTitle')} subtitle={t('kitchenSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.green} />}
      >
        {isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void refetch()} />
        ) : tickets.length === 0 ? (
          <EmptyState icon="restaurant-outline" title={t('kitchenEmpty')} description={t('kitchenEmptyDesc')} />
        ) : (
          <>
            {queued.length > 0 && (
              <>
                <Text style={styles.section}>{t('queuedLabel').toUpperCase()} ({queued.length})</Text>
                {queued.map((s: any) => <Ticket key={s._id || s.id} sale={s} />)}
              </>
            )}
            {ready.length > 0 && (
              <>
                <Text style={styles.section}>{t('readyLabel').toUpperCase()} ({ready.length})</Text>
                {ready.map((s: any) => <Ticket key={s._id || s.id} sale={s} />)}
              </>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 8 },
  section: { color: c.muted, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, marginTop: 10, marginBottom: 2 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  title: { fontSize: 14, fontWeight: '800', color: c.ink },
  sub: { fontSize: 12, color: c.muted, marginTop: 2 },
  items: { fontSize: 11, color: c.muted, marginTop: 3, fontStyle: 'italic' },
  readyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: c.green, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12,
  },
  readyBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  readyBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#E7F6EC', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10,
  },
  readyBadgeText: { color: '#15803D', fontSize: 12, fontWeight: '800' },
}));
