import React, { useMemo, useState } from 'react';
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
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { useBusinessSummary, useBusinessInventory } from '../features/business/hooks';
import WorkspaceSwitcherSheet from './WorkspaceSwitcherSheet';
import { Card, colors, formatKes, Screen, themedSheet } from './ui';
import { SkeletonCard } from './Skeleton';
import { useI18n } from '../i18n/LanguageContext';
import { useWalletVisibility } from '../features/finance/walletVisibility';
import { ThemeTokens } from '../theme/tokens';

function timeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// Business-native Home tab for business workspaces. Mirrors the group
// home layout but sources everything from the business summary —
// cash in/out/net, available cash, low-stock alerts and recent sales —
// never the chama wallet, contributions or MGR surfaces.
export default function BusinessHomeScreen() {
  const { user, workspace } = useAuth();
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();

  const [switcherOpen, setSwitcherOpen] = useState(false);

  const summaryQuery = useBusinessSummary();
  const inventoryQuery = useBusinessInventory();

  const firstName = user?.name?.trim().split(/\s+/)[0] || t('friendFallback');
  const balanceHidden = !useWalletVisibility();
  const fmt = (n: number | string) => (balanceHidden ? '••••••' : formatKes(n));

  const summary = summaryQuery.data;
  const dash = summary?.dashboard;
  const cashIn = Number(dash?.cashIn ?? 0);
  const cashOut = Number(dash?.cashOut ?? 0);
  const netCash = Number(dash?.netCash ?? cashIn - cashOut);
  const availableCash = Number(dash?.availableCash ?? 0);

  const lowStockCount = useMemo(() => {
    const items = Array.isArray(inventoryQuery.data) ? inventoryQuery.data : [];
    return items.filter(
      (i: any) => i.track_stock !== false && Number(i.quantity || 0) <= Number(i.reorder_level ?? 5)
    ).length;
  }, [inventoryQuery.data]);

  const recentSales = useMemo(() => {
    const list = summary?.recentSales || summary?.recentTransactions || [];
    return list.slice(0, 3);
  }, [summary]);

  const quickActions = [
    { key: 'pos', label: t('bizPos'), icon: 'cart-outline', route: '/business/pos' },
    { key: 'sale', label: t('bizRecordSale'), icon: 'cash-outline', route: '/business/sales' },
    { key: 'expense', label: t('bizRecordExpense'), icon: 'remove-circle-outline', route: '/business/expenses' },
    { key: 'inventory', label: t('bizInventory'), icon: 'cube-outline', route: '/business/inventory' },
  ];

  const openSwitcher = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setSwitcherOpen(true);
  };

  const go = async (route: string) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    router.push(route as any);
  };

  const isRefreshing = summaryQuery.isRefetching || inventoryQuery.isRefetching;

  return (
    <>
      <Screen padBottom={false}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={async () => {
                await Promise.all([summaryQuery.refetch(), inventoryQuery.refetch()]);
              }}
              tintColor={colors.green}
            />
          }
        >
          {/* Header */}
          <View style={styles.top}>
            <View>
              <Text style={styles.greeting}>{timeGreeting()},</Text>
              <Text style={styles.name}>{firstName}</Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => go('/(tabs)/chat')}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel={t('a11yInbox')}
                hitSlop={8}
              >
                <Ionicons name="notifications-outline" size={20} color={colors.ink} />
              </Pressable>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{firstName.slice(0, 1).toUpperCase()}</Text>
              </View>
            </View>
          </View>

          {/* Workspace selector */}
          <Pressable
            onPress={openSwitcher}
            style={styles.workspaceLine}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySwitchWorkspace')}
          >
            <Text style={styles.workspaceName} numberOfLines={1}>
              {activeWorkspace?.name || workspace?.name || t('bizWorkspaceFallback')}
            </Text>
            <View style={styles.workspaceRight}>
              <Text style={styles.role}>{workspace?.role ? String(workspace.role).toUpperCase() : 'STAFF'}</Text>
              <Ionicons name="chevron-down" size={14} color={colors.muted} style={{ marginLeft: 4 }} />
            </View>
          </Pressable>

          {/* 1. Cash snapshot */}
          <Text style={styles.sectionLabel}>{t('myFinances')}</Text>
          {summaryQuery.isLoading ? (
            <SkeletonCard />
          ) : (
            <View style={styles.snapshotGrid}>
              <Pressable style={styles.snapshotCard} onPress={() => go('/business/dashboard')}>
                <Text style={styles.snapshotLabel}>{t('bizCashIn')}</Text>
                <Text style={styles.snapshotValue}>{cashIn > 0 ? fmt(cashIn) : '—'}</Text>
              </Pressable>
              <Pressable style={styles.snapshotCard} onPress={() => go('/business/dashboard')}>
                <Text style={styles.snapshotLabel}>{t('bizCashOut')}</Text>
                <Text style={styles.snapshotValue}>{cashOut > 0 ? fmt(cashOut) : '—'}</Text>
              </Pressable>
              <Pressable style={styles.snapshotCard} onPress={() => go('/business/dashboard')}>
                <Text style={styles.snapshotLabel}>{t('bizNetCash')}</Text>
                <Text style={styles.snapshotValue}>{netCash !== 0 ? fmt(netCash) : '—'}</Text>
              </Pressable>
              <Pressable style={styles.snapshotCard} onPress={() => go('/business/dashboard')}>
                <Text style={styles.snapshotLabel}>{t('bizAvailableCash')}</Text>
                <Text style={styles.snapshotValue}>{availableCash > 0 ? fmt(availableCash) : '—'}</Text>
              </Pressable>
            </View>
          )}

          {/* 2. Needs attention — low stock */}
          {lowStockCount > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.sectionLabel}>{t('needsAttention')}</Text>
              <Card style={styles.attentionCard}>
                <Pressable
                  style={({ pressed }) => [styles.attentionRow, pressed && styles.rowPressed]}
                  onPress={() => go('/business/inventory')}
                  accessibilityRole="button"
                >
                  <View style={styles.attentionIcon}>
                    <Ionicons name="alert-circle-outline" size={16} color={colors.orange} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.attentionTitle}>{t('bizLowStock', { count: lowStockCount })}</Text>
                    <Text style={styles.attentionSub}>{t('bizLowStockHint')}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                </Pressable>
              </Card>
            </View>
          )}

          {/* 3. Quick actions */}
          <View style={styles.quickRow}>
            {quickActions.map((action) => (
              <Pressable
                key={action.key}
                style={({ pressed }) => [styles.quickBtn, pressed && styles.rowPressed]}
                onPress={() => go(action.route)}
                accessibilityRole="button"
              >
                <View style={styles.quickIcon}>
                  <Ionicons name={action.icon as any} size={20} color={colors.green} />
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>{action.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* 4. My Business */}
          <Pressable
            style={({ pressed }) => [styles.bizCard, pressed && styles.rowPressed]}
            onPress={() => go('/(tabs)/chama')}
            accessibilityRole="button"
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.bizLabel}>{t('myBusiness')}</Text>
              <Text style={styles.bizName} numberOfLines={1}>
                {activeWorkspace?.name || workspace?.name || t('bizWorkspaceFallback')}
              </Text>
              <Text style={styles.bizMeta} numberOfLines={1}>
                {[
                  summary?.profile?.category_label || summary?.profile?.category || null,
                  availableCash > 0 ? `${t('bizAvailableCash')}: ${fmt(availableCash)}` : null,
                ].filter(Boolean).join(' · ') || t('bizSubtitle')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>

          {/* 5. Recent sales */}
          {recentSales.length > 0 && (
            <View style={{ gap: 10 }}>
              <Text style={styles.sectionLabel}>{t('bizRecentSales')}</Text>
              {recentSales.map((tx: any, index: number) => (
                <Card key={tx._id || tx.id || index}>
                  <View style={styles.activityRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.activityTitle} numberOfLines={1}>
                        {tx.description || tx.customer_name || t('bizSaleFallback')}
                      </Text>
                      <Text style={styles.activityDate}>
                        {tx.createdAt
                          ? new Date(tx.createdAt).toLocaleDateString('en-KE')
                          : ''}
                        {tx.payment_channel ? ` · ${tx.payment_channel}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.activityAmount}>{fmt(Number(tx.amount ?? 0))}</Text>
                  </View>
                </Card>
              ))}
            </View>
          )}
        </ScrollView>
      </Screen>

      <WorkspaceSwitcherSheet visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 28 },
  top: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: -6,
  },
  greeting: { color: c.muted, fontSize: 15 },
  name: { color: c.ink, fontSize: 26, fontWeight: '900', marginTop: 3 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: c.white,
    borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
  avatar: {
    width: 46, height: 46, borderRadius: 16,
    backgroundColor: '#d8eee2', alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: c.green, fontWeight: '900', fontSize: 18 },
  workspaceLine: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
  },
  workspaceName: { color: c.ink, fontWeight: '800', fontSize: 15, flex: 1 },
  workspaceRight: { flexDirection: 'row', alignItems: 'center' },
  role: {
    fontSize: 11, color: c.green, fontWeight: '800',
    backgroundColor: c.mint, borderRadius: 100, overflow: 'hidden',
    paddingVertical: 5, paddingHorizontal: 10, letterSpacing: 0.5,
  },
  sectionLabel: { color: c.muted, fontSize: 12, letterSpacing: 1, fontWeight: '800' },
  snapshotGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 10,
  },
  snapshotCard: {
    flexGrow: 1, flexBasis: '47%',
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    padding: 14, gap: 4, minHeight: 76,
    justifyContent: 'center',
  },
  snapshotLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 0.6, textTransform: 'uppercase',
  },
  snapshotValue: { color: c.ink, fontSize: 16, fontWeight: '900' },
  attentionCard: { paddingVertical: 4, paddingHorizontal: 0, overflow: 'hidden' },
  attentionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 16, minHeight: 52,
  },
  rowPressed: { backgroundColor: c.paper },
  attentionIcon: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: `${c.orange}18`,
    alignItems: 'center', justifyContent: 'center',
  },
  attentionTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  attentionSub: { color: c.muted, fontSize: 12, marginTop: 1 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickBtn: {
    flex: 1, alignItems: 'center', gap: 8,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    paddingVertical: 14, paddingHorizontal: 4,
  },
  quickIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  quickLabel: { color: c.ink, fontSize: 12, fontWeight: '800' },
  bizCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    padding: 16,
  },
  bizLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 1, marginBottom: 3,
  },
  bizName: { color: c.ink, fontSize: 16, fontWeight: '900' },
  bizMeta: { color: c.muted, fontSize: 12, marginTop: 3 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  activityTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  activityDate: { color: c.muted, fontSize: 12, marginTop: 3 },
  activityAmount: { color: c.green, fontSize: 15, fontWeight: '900' },
}));
