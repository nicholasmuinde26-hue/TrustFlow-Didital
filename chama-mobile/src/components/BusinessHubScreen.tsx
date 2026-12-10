import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { useMobileNav, ResolvedNavItem } from '../navigation/useMobileNav';
import ContinueOnWebCard from './ContinueOnWebCard';
import AreaIcon from './AreaIcon';
import { colors, Screen, themedSheet } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { I18nKey } from '../constants/i18n';
import { ThemeTokens } from '../theme/tokens';

// Mirrors the web business workspace: trading dashboard plus sales,
// expenses, inventory, kitchen tickets, rentals and staff. Marketplace
// publishing lives on the inventory screen; deeper settings stay web-only
// (ContinueOnWebCard points there).
const BUSINESS_NAV_GROUPS: { titleKey: I18nKey; keys: string[] }[] = [
  { titleKey: 'grpMoney', keys: ['biz-pos', 'biz-sales', 'biz-expenses'] },
  { titleKey: 'grpServices', keys: ['biz-inventory', 'biz-kitchen', 'biz-rentals'] },
  { titleKey: 'grpCommunity', keys: ['biz-customers', 'biz-suppliers', 'biz-staff'] },
];

const BUSINESS_SUBTITLE_KEYS: Record<string, I18nKey> = {
  'biz-dashboard': 'bizDashboardSub',
  'biz-pos': 'bizPosSub',
  'biz-sales': 'bizSalesSub',
  'biz-expenses': 'bizExpensesSub',
  'biz-inventory': 'bizInventorySub',
  'biz-kitchen': 'bizKitchenSub',
  'biz-rentals': 'bizRentalsSub',
  'biz-staff': 'bizStaffSub',
  'biz-customers': 'bizCustomersSub',
  'biz-suppliers': 'bizSuppliersSub',
};

const BUSINESS_ITEM_ROUTES: Record<string, string> = {
  'biz-dashboard': '/business/dashboard',
  'biz-pos': '/business/pos',
  'biz-sales': '/business/sales',
  'biz-expenses': '/business/expenses',
  'biz-inventory': '/business/inventory',
  'biz-customers': '/business/customers',
  'biz-suppliers': '/business/suppliers',
  'biz-kitchen': '/business/kitchen',
  'biz-rentals': '/business/rentals',
  'biz-staff': '/business/staff',
};

/**
 * Hub screen rendered inside the Business bottom tab for business workspaces.
 */
export default function BusinessHubScreen() {
  const { t } = useI18n();
  const { all } = useMobileNav();
  const { activeWorkspace } = useWorkspace();

  const items = all.filter((i) => i.shell === 'business');
  const dashboardItem = items.find((i) => i.key === 'biz-dashboard');

  const groups = BUSINESS_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.keys
      .map((key) => items.find((i) => i.key === key))
      .filter((item): item is ResolvedNavItem => Boolean(item)),
  })).filter((group) => group.items.length > 0);

  const onPress = (item: ResolvedNavItem) => {
    const route = BUSINESS_ITEM_ROUTES[item.key];
    if (route) router.push(route as any);
  };

  return (
    <Screen padBottom={false}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.groupTitle}>{activeWorkspace?.name || t('bizWorkspaceFallback')}</Text>
        <Text style={styles.groupSubtitle}>{t('bizSubtitle')}</Text>

        {dashboardItem && (
          <Pressable
            style={({ pressed }) => [styles.dashboardCard, pressed && styles.rowPressed]}
            onPress={() => onPress(dashboardItem)}
            accessibilityRole="button"
          >
            <AreaIcon name={dashboardItem.icon} color="#ffffff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.dashboardTitle}>{dashboardItem.label}</Text>
              <Text style={styles.dashboardSub}>{t(BUSINESS_SUBTITLE_KEYS[dashboardItem.key] || 'bizDashboardSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.8)" />
          </Pressable>
        )}

        {groups.map((group) => (
          <View key={group.titleKey} style={styles.groupSection}>
            <Text style={styles.sectionLabel}>{t(group.titleKey)}</Text>
            <View style={styles.listCard}>
              {group.items.map((item, index) => (
                <React.Fragment key={item.key}>
                  {index > 0 && <View style={styles.divider} />}
                  <Pressable
                    style={({ pressed }) => [styles.navRow, pressed && styles.rowPressed]}
                    onPress={() => onPress(item)}
                    accessibilityRole="button"
                  >
                    <AreaIcon name={item.icon} color={item.areaColor} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{item.label}</Text>
                      <Text style={styles.rowSubtitle}>{t(BUSINESS_SUBTITLE_KEYS[item.key] || 'bizSalesSub')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          </View>
        ))}

        <ContinueOnWebCard
          title={t('bizWebToolsTitle')}
          description={t('bizWebToolsDesc')}
          url={`https://app.chamamanager.co.ke/workspace/${activeWorkspace?._id || activeWorkspace?.id}/business`}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  groupTitle: {
    color: c.ink,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 8,
  },
  groupSubtitle: {
    color: c.muted,
    fontSize: 13,
    marginTop: 2,
    marginBottom: 16,
  },
  dashboardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#0f766e',
    padding: 18,
    borderRadius: 22,
  },
  dashboardTitle: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '800',
  },
  dashboardSub: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    marginTop: 2,
  },
  groupSection: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#4F6455',
    paddingLeft: 4,
    textTransform: 'uppercase',
  },
  listCard: {
    backgroundColor: c.white,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#0A3F22',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 64,
  },
  rowPressed: {
    backgroundColor: c.paper,
  },
  rowTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  rowSubtitle: {
    color: c.muted,
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: c.line,
    marginLeft: 70,
  },
}));
