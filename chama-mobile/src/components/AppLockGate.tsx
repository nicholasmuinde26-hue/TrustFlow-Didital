import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../auth/AuthContext';
import { useAppSettings } from '../settings/appSettings';
import { useI18n } from '../i18n/LanguageContext';
import { authenticateWithBiometrics, hasBiometrics } from '../leadership/biometrics';
import { colors } from './ui';

/**
 * App lock — when enabled in Settings, the dashboard is covered by a
 * biometric / device-passcode gate on cold start and every return from
 * the background. This is the first line of defence if a phone is lost
 * or handed to the wrong person; money movement is still separately
 * gated by the server-side wallet PIN step-up.
 *
 * Devices with no biometric hardware AND no passcode can't be locked —
 * the gate fails open there rather than locking the member out forever.
 */
export default function AppLockGate() {
  const { user, logout } = useAuth();
  const { appLock } = useAppSettings();
  const { t } = useI18n();
  const [locked, setLocked] = useState(false);
  const appState = useRef(AppState.currentState);
  const userId = user?._id || user?.id;

  const unlock = useCallback(async () => {
    const biometricCapable = await hasBiometrics();
    const ok = await authenticateWithBiometrics(t('lockReason'));
    if (ok) {
      setLocked(false);
      return;
    }
    // No usable device credential at all → don't lock the member out.
    if (!biometricCapable) setLocked(false);
  }, [t]);

  // Lock on sign-in / cold start when the setting is on. Deferred a tick
  // so the state update isn't synchronous inside the effect body.
  useEffect(() => {
    if (!userId || !appLock) return;
    const id = setTimeout(() => {
      setLocked(true);
      void unlock();
    }, 0);
    return () => clearTimeout(id);
  }, [userId, appLock, unlock]);

  // Re-lock whenever the app returns from background/inactive.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const wasHidden = appState.current?.match(/inactive|background/);
      appState.current = state;
      if (wasHidden && state === 'active' && userId && appLock) {
        setLocked(true);
        void unlock();
      }
    });
    return () => sub.remove();
  }, [userId, appLock, unlock]);

  // appLock/userId are part of the render guard, so disabling the setting
  // or signing out hides the overlay even if `locked` is still true.
  if (!locked || !userId || !appLock) return null;

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <View style={styles.card}>
        <View style={styles.logoMark}>
          <Ionicons name="lock-closed" size={30} color={colors.white} />
        </View>
        <Text style={styles.title}>ChamaManager</Text>
        <Text style={styles.sub}>{t('lockSub')}</Text>
        <Pressable
            style={styles.unlockBtn}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              void unlock();
            }}
            accessibilityRole="button"
          >
            <Ionicons name="finger-print-outline" size={18} color={colors.white} />
            <Text style={styles.unlockText}>{t('lockUnlock')}</Text>
          </Pressable>
        <Pressable
          style={styles.logoutBtn}
          onPress={async () => {
            await logout();
            router.replace('/(auth)/welcome' as any);
          }}
          accessibilityRole="button"
        >
          <Text style={styles.logoutText}>{t('lockSignOut')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(13, 20, 16, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    width: '82%',
    maxWidth: 340,
    gap: 8,
  },
  logoMark: {
    width: 64, height: 64, borderRadius: 20,
    backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center',
    marginBottom: 6,
  },
  title: { color: colors.ink, fontSize: 22, fontWeight: '900' },
  sub: { color: colors.muted, fontSize: 14, marginBottom: 10 },
  unlockBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: colors.green, borderRadius: 14,
    paddingVertical: 13, paddingHorizontal: 28, marginTop: 6,
  },
  unlockText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  logoutBtn: { paddingVertical: 10, marginTop: 4 },
  logoutText: { color: colors.red, fontSize: 14, fontWeight: '700' },
});
