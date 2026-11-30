import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, usePathname, useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../settings/haptics';
import { useI18n } from '../i18n/LanguageContext';
import { colors } from './ui';

// Routes where a floating button would sit on top of another control:
// auth/onboarding flows, the assistant itself, calls, PIN entry, and
// payment/composer modals.
const HIDDEN_EXACT = new Set([
  '/assistant',
  '/call',
  '/wallet-pin',
  '/contribute',
  '/create-group',
  '/join',
  '/dm',
  '/profile',
  '/settings',
  '/kyc',
]);

// Global floating entry to the Chama Assistant — mirrors the web's
// floating assistant button, docked bottom-right. Hidden on auth flows
// and immersive screens (calls, PIN pads, payment modals); raised above
// the tab bar and the leadership desk's bottom nav so it never sits on
// top of another control.
export default function AssistantFab() {
  const { t } = useI18n();
  const pathname = usePathname();
  const segments = useSegments();
  const insets = useSafeAreaInsets();

  const hidden =
    segments[0] === '(auth)' ||
    HIDDEN_EXACT.has(pathname) ||
    (segments[0] === '(tabs)' && segments[1] === 'me');
  if (hidden) return null;

  const inTabs = segments[0] === '(tabs)';
  const inLeadershipHome = segments[0] === 'leadership' && segments.length <= 1;
  const bottom = insets.bottom + (inTabs || inLeadershipHome ? 88 : 18);

  return (
    <Pressable
      onPress={() => {
        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        router.push({ pathname: '/assistant', params: { from: pathname } } as any);
      }}
      style={[styles.fab, { bottom }]}
      accessibilityRole="button"
      accessibilityLabel={t('assistant')}
    >
      <Ionicons name="sparkles" size={22} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0f172a',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
});
