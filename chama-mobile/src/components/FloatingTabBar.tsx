import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs/types';
import * as Haptics from '@/src/settings/haptics';
import { useAppColors } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { useWorkspace } from '../workspace/WorkspaceContext';

// Floating pill tab bar (mockup: "Chama app_ bottom navigation upgrade").
// A frosted card floats above the safe area; a green bubble slides under the
// active tab and the active icon rises into it. Long-press Money opens quick
// actions. Built on the vendored bottom-tabs contract (navigateToTab).

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: 'home-outline',
  money: 'wallet-outline',
  chama: 'people-outline',
  chat: 'file-tray-full-outline',
  me: 'person-outline',
};

const BAR_HEIGHT = 64;
const BUBBLE = 52;
const ICON_RISE = 17;
const SPRING = { damping: 16, stiffness: 190, mass: 0.9 } as const;

function TabItem({
  focused,
  label,
  icon,
  badge,
  ink,
  muted,
  surface,
  onPress,
  onLongPress,
}: {
  focused: boolean;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  badge?: number | string;
  ink: string;
  muted: string;
  surface: string;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const progress = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    progress.value = withSpring(focused ? 1 : 0, SPRING);
  }, [focused, progress]);

  const iconWrap = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [0, -ICON_RISE]) },
      { scale: interpolate(progress.value, [0, 1], [1, 1.12]) },
    ],
  }));

  const badgeWrap = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [1, 0]),
    transform: [{ scale: interpolate(progress.value, [0, 1], [1, 0.4]) }],
  }));

  const badgeCount = badge != null && badge !== '' && Number(badge) !== 0 ? badge : null;

  return (
    <Pressable
      style={styles.tab}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={380}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      android_ripple={{ color: 'rgba(15,122,42,0.08)', borderless: false }}
    >
      <View style={styles.tabInner}>
        <Animated.View style={[styles.iconSlot, iconWrap]}>
          <Ionicons name={icon} size={23} color={focused ? '#FFFFFF' : muted} />
          {badgeCount != null && (
            <Animated.View style={[styles.badgePing, badgeWrap]} pointerEvents="none">
              <PingRing color="#E0342B" />
              <View style={[styles.badge, { backgroundColor: '#E0342B', borderColor: surface }]}>
                <Text style={styles.badgeText}>
                  {typeof badgeCount === 'number' && badgeCount > 99 ? '99+' : badgeCount}
                </Text>
              </View>
            </Animated.View>
          )}
        </Animated.View>
        <Text style={[styles.label, { color: focused ? ink : muted, fontWeight: focused ? '800' : '600' }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

// Expanding ring behind the badge — the mockup's "ping".
function PingRing({ color }: { color: string }) {
  const ring = useSharedValue(0);
  useEffect(() => {
    ring.value = withRepeat(withTiming(1, { duration: 1400 }), -1, false);
  }, [ring]);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(ring.value, [0, 1], [0.7, 0]),
    transform: [{ scale: interpolate(ring.value, [0, 1], [0.6, 1.9]) }],
  }));
  return <Animated.View style={[styles.pingRing, { borderColor: color }, style]} pointerEvents="none" />;
}

export default function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const c = useAppColors();
  const { t } = useI18n();
  const { type } = useWorkspace();
  const isBurial = type === 'burial-chama';
  const router = useRouter();
  const [barWidth, setBarWidth] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);

  const routes = useMemo(
    () => state.routes.filter((r) => !(descriptors[r.key]?.options as { hidden?: boolean } | undefined)?.hidden),
    [state.routes, descriptors]
  );

  const focusedRoute = state.routes[state.index];
  const activeIdx = Math.max(0, routes.findIndex((r) => r.key === focusedRoute?.key));
  const segW = routes.length ? barWidth / routes.length : 0;

  const bubbleX = useSharedValue(0);
  useEffect(() => {
    bubbleX.value = withSpring(activeIdx * segW, SPRING);
  }, [activeIdx, segW, bubbleX]);

  const bubbleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: bubbleX.value }] }));

  const bottomPad = Math.max(insets.bottom, 12);

  const onTabPress = (route: (typeof routes)[number], focused: boolean) => {
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) {
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
      navigateToTab(route.key);
    }
  };

  const onTabLongPress = (route: (typeof routes)[number]) => {
    emitter.emit({ type: 'tabLongPress', target: route.key });
    if (route.name === 'money') {
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
      setQuickOpen(true);
    }
  };

  // Burial chamas get welfare quick actions (pay dues, check cover,
  // statements) instead of the standard money shortcuts — withdrawals
  // don't apply to the shared welfare fund.
  const quickActions = isBurial
    ? [
        { icon: 'phone-portrait-outline' as const, label: t('payNow'), href: '/contribute' },
        { icon: 'shield-checkmark-outline' as const, label: t('myCover'), href: '/chama/welfare-cover' },
        { icon: 'document-text-outline' as const, label: t('viewStatements'), href: '/statements' },
      ]
    : [
        { icon: 'phone-portrait-outline' as const, label: t('payNow'), href: '/contribute' },
        { icon: 'arrow-up-outline' as const, label: t('requestWithdrawal'), href: '/withdrawals' },
        { icon: 'document-text-outline' as const, label: t('viewStatements'), href: '/statements' },
      ];

  return (
    <View style={{ marginHorizontal: 14, marginBottom: bottomPad }} pointerEvents="box-none">
      <View
        style={[styles.bar, { backgroundColor: c.surface, borderColor: c.line }]}
        onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      >
        {/* Sliding bubble */}
        {segW > 0 && (
          <Animated.View style={[styles.bubbleTrack, { width: segW }, bubbleStyle]} pointerEvents="none">
            <View style={[styles.bubble, { backgroundColor: c.green, shadowColor: c.green }]} />
          </Animated.View>
        )}

        {routes.map((route) => {
          const focused = route.key === focusedRoute?.key;
          const { options } = descriptors[route.key];
          const label = typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title || route.name;
          return (
            <TabItem
              key={route.key}
              focused={focused}
              label={String(label)}
              icon={route.name === 'money' && isBurial ? 'heart-outline' : ICONS[route.name] || 'ellipse-outline'}
              badge={options.tabBarBadge}
              ink={c.ink}
              muted={c.muted}
              surface={c.surface}
              onPress={() => onTabPress(route, focused)}
              onLongPress={() => onTabLongPress(route)}
            />
          );
        })}
      </View>

      {/* Long-press quick actions (Money tab) */}
      <Modal visible={quickOpen} transparent animationType="fade" onRequestClose={() => setQuickOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setQuickOpen(false)} accessibilityLabel={t('cancel')} />
          <View style={[styles.quickRow, { bottom: BAR_HEIGHT + bottomPad + 16 }]}>
            {quickActions.map((a) => (
              <Pressable
                key={a.href}
                style={[styles.quickBtn, { backgroundColor: c.deepGreen }]}
                onPress={() => { setQuickOpen(false); router.push(a.href as any); }}
                accessibilityRole="button"
                accessibilityLabel={a.label}
              >
                <Ionicons name={a.icon} size={15} color="#fff" />
                <Text style={styles.quickBtnText}>{a.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: BAR_HEIGHT,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    // Soft lift shadow (mockup: 0 10px 30px rgba(10,77,36,.22))
    shadowColor: '#0A3F22',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  bubbleTrack: {
    position: 'absolute',
    left: 0,
    // Bubble center ~15px below card top; it protrudes above the card like
    // the mockup, so the bar must NOT clip overflow.
    top: -11,
    height: BUBBLE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: BUBBLE / 2,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  tab: { flex: 1, justifyContent: 'center' },
  tabInner: { alignItems: 'center', gap: 1 },
  iconSlot: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, letterSpacing: 0.1 },
  badgePing: {
    position: 'absolute',
    top: -7,
    right: -11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pingRing: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
  },
  badge: {
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  modalRoot: { flex: 1, backgroundColor: 'rgba(5,30,15,0.35)' },
  quickRow: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  quickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  quickBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
