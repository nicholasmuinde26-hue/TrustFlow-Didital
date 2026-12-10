import { Tabs, usePathname, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-worklets';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useAppSettings } from '../../src/settings/appSettings';
import { useInboxBadge } from '../../src/features/notifications/useInboxBadge';
import { useAppColors } from '../../src/components/ui';
import FloatingTabBar from '../../src/components/FloatingTabBar';

// Route name -> the tab key the backend reports in
// capabilities.navigation.visibleTabs.
const TAB_KEYS: Record<string, string> = {
  index: 'home',
  money: 'money',
  business: 'business',
  chama: 'chama',
  chat: 'inbox',
  me: 'me',
};

const TAB_ROUTES = ['index', 'money', 'business', 'chama', 'chat', 'me'] as const;

const DEFAULT_BUSINESS_TABS = ['home', 'money', 'business', 'me'];
const DEFAULT_CHAMA_TABS = ['home', 'money', 'chama', 'inbox', 'me'];

export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { type, capabilities } = useWorkspace();
  const { swipeTabs } = useAppSettings();
  // Inbox badge = unread notices + unread messages + new announcements,
  // computed app-wide so it's correct even before the Inbox is opened.
  const inboxBadge = useInboxBadge().total;
  // Subscribe to the color scheme so tab options re-evaluate on toggle.
  useAppColors();

  // The backend decides which tabs a workspace gets (business workspaces
  // show Home, Money, Business, Me and hide Chama/Inbox). Fall back to
  // the workspace-type defaults while capabilities load or if absent.
  const fallbackTabs = type === 'business' ? DEFAULT_BUSINESS_TABS : DEFAULT_CHAMA_TABS;
  const visibleTabs = capabilities?.navigation?.visibleTabs?.length
    ? capabilities.navigation.visibleTabs
    : fallbackTabs;
  const isVisible = (routeName: string) => visibleTabs.includes(TAB_KEYS[routeName]);
  const visibleRoutes = TAB_ROUTES.filter(isVisible);

  // The middle tab is the workspace hub — label it for the workspace
  // type rather than always saying "Chama". Burial chamas relabel the
  // money tab "Welfare", matching the web's "Welfare & Cover" section.
  const hubTitle =
    type === 'contribution-group' ? 'Group'
    : type === 'business' ? 'Business'
    : 'Chama';
  const moneyTitle = type === 'burial-chama' ? 'Welfare' : 'Money';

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
            tabBar={(props) => <FloatingTabBar {...props} />}
            screenOptions={{
              headerShown: false,
            }}
          >
            <Tabs.Screen name="index" options={{ title: 'Home', href: isVisible('index') ? undefined : null }} />
            <Tabs.Screen name="money" options={{ title: moneyTitle, href: isVisible('money') ? undefined : null }} />
            <Tabs.Screen name="business" options={{ title: 'Business', href: isVisible('business') ? undefined : null }} />
            <Tabs.Screen name="chama" options={{ title: hubTitle, href: isVisible('chama') ? undefined : null }} />
            <Tabs.Screen
              name="chat"
              options={{
                title: 'Inbox',
                href: isVisible('chat') ? undefined : null,
                tabBarBadge: inboxBadge > 0 ? inboxBadge : undefined,
              }}
            />
            <Tabs.Screen name="me" options={{ title: 'Me', href: isVisible('me') ? undefined : null }} />
          </Tabs>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
