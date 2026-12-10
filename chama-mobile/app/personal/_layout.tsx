import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppColors } from '../../src/components/ui';

// Personal Space shell — user-scoped, no workspace required. Tabs mirror the
// web PersonalSpacePage sections: Today (dashboard), Money (entries),
// Goals, Insights, Bills (obligations) and More (budgets, debts, group bridge).
const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: 'today-outline',
  money: 'wallet-outline',
  goals: 'flag-outline',
  insights: 'analytics-outline',
  bills: 'receipt-outline',
  more: 'ellipsis-horizontal',
};

export default function PersonalLayout() {
  const colors = useAppColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.green,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.line },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: ({ color, size }) => <Ionicons name={ICONS.index} color={color as string} size={size} /> }} />
      <Tabs.Screen name="money" options={{ title: 'Money', tabBarIcon: ({ color, size }) => <Ionicons name={ICONS.money} color={color as string} size={size} /> }} />
      <Tabs.Screen name="goals" options={{ title: 'Goals', tabBarIcon: ({ color, size }) => <Ionicons name={ICONS.goals} color={color as string} size={size} /> }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights', tabBarIcon: ({ color, size }) => <Ionicons name={ICONS.insights} color={color as string} size={size} /> }} />
      <Tabs.Screen name="bills" options={{ title: 'Bills', tabBarIcon: ({ color, size }) => <Ionicons name={ICONS.bills} color={color as string} size={size} /> }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: ({ color, size }) => <Ionicons name={ICONS.more} color={color as string} size={size} /> }} />
      <Tabs.Screen name="review" options={{ href: null }} />
    </Tabs>
  );
}
