import { Tabs, usePathname, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-worklets';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, useAppColors } from '../../src/components/ui';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useAppSettings } from '../../src/settings/appSettings';
import { useInboxBadge } from '../../src/features/notifications/useInboxBadge';

const iconNames: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: 'home-outline',
  money: 'wallet-outline',
  chama: 'people-outline',
  chat: 'file-tray-full-outline',
  me: 'person-outline',
};

// Route name -> the tab key the backend reports in
// capabilities.navigation.visibleTabs.
const TAB_KEYS: Record<string, string> = {
  index: 'home',
  money: 'money',
  chama: 'chama',
  chat: 'inbox',
  me: 'me',
};

const TAB_ROUTES = ['index', 'money', 'chama', 'chat', 'me'] as const;

const ALL_TABS = ['home', 'money', 'chama', 'inbox', 'me'];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { type, capabilities } = useWorkspace();
  const { swipeTabs } = useAppSettings();
  // Inbox badge = unread notices + unread messages + new announcements,
  // computed app-wide so it's correct even before the Inbox is opened.
  const inboxBadge = useInboxBadge().total;
  // Subscribe to the color scheme so tabBar options re-evaluate on toggle.
  useAppColors();
  const bottomInset = Math.max(insets.bottom, 12);

  // The backend decides which tabs a workspace gets (business workspaces
  // have no chama hub or inbox). Fall back to the full bar while
  // capabilities load or if the field is absent.
  const visibleTabs = capabilities?.navigation?.visibleTabs?.length
    ? capabilities.navigation.visibleTabs
    : ALL_TABS;
  const isVisible = (routeName: string) => visibleTabs.includes(TAB_KEYS[routeName]);
  const visibleRoutes = TAB_ROUTES.filter(isVisible);

  // The middle tab is the workspace hub — label it for the workspace
  // type rather than always saying "Chama".
  const hubTitle =
    type === 'contribution-group' ? 'Group'
    : type === 'business' ? 'Business'
    : 'Chama';

  // Swipe left/right to move between adjacent visible tabs. The pan only
  // activates on clearly horizontal movement, so vertical scrolling inside
  // a tab is unaffected. It lives in this layout, so pushed screens (chat,
  // detail pages) never see it.
  const firstSegment = pathname.split('/').filter(Boolean)[0];
  const currentRoute = (visibleRoutes as readonly string[]).includes(firstSegment ?? '')
    ? firstSegment!
    : 'index';

  const goToAdjacentTab = (direction: 1 | -1) => {
    const idx = visibleRoutes.indexOf(currentRoute as (typeof visibleRoutes)[number]);
    const target = visibleRoutes[idx + direction];
    if (target) router.navigate(target === 'index' ? '/' : `/${target}`);
  };

  const panGesture = Gesture.Pan()
    .enabled(swipeTabs)
    .activeOffsetX([-20, 20])
    .failOffsetY([-14, 14])
    .onEnd((e) => {
      if (Math.abs(e.translationX) >= 56) {
        runOnJS(goToAdjacentTab)(e.translationX < 0 ? 1 : -1);
      }
    });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <GestureDetector gesture={panGesture}>
        <View style={{ flex: 1 }}>
          <Tabs
            screenOptions={({ route }) => ({
              headerShown: false,
              tabBarActiveTintColor: colors.green,
              tabBarInactiveTintColor: colors.muted,
              tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
              tabBarStyle: {
                height: 60 + bottomInset,
                paddingTop: 8,
                paddingBottom: bottomInset,
                borderTopColor: colors.line,
                backgroundColor: colors.white,
              },
              tabBarIcon: ({ color, size }) => (
                <Ionicons
                  name={iconNames[route.name] || 'ellipse-outline'}
                  size={size}
                  color={String(color)}
                />
              ),
            })}
          >
            <Tabs.Screen name="index" options={{ title: 'Home', href: isVisible('index') ? undefined : null }} />
            <Tabs.Screen name="money" options={{ title: 'Money', href: isVisible('money') ? undefined : null }} />
            <Tabs.Screen name="chama" options={{ title: hubTitle, href: isVisible('chama') ? undefined : null }} />
            <Tabs.Screen
              name="chat"
              options={{
                title: 'Inbox',
                href: isVisible('chat') ? undefined : null,
                tabBarBadge: inboxBadge > 0 ? inboxBadge : undefined,
                tabBarBadgeStyle: { backgroundColor: colors.red, color: colors.white, fontSize: 10, fontWeight: '800' },
              }}
            />
            <Tabs.Screen name="me" options={{ title: 'Me', href: isVisible('me') ? undefined : null }} />
          </Tabs>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
