import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../api/client';
import { useI18n } from '../i18n/LanguageContext';
import { colors, themedSheet } from './ui';

WebBrowser.maybeCompleteAuthSession();

const googleConfig = {
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
};

/** Google sign-in requires the client ID matching the current platform —
 *  Android needs androidClientId, iOS needs iosClientId, web needs
 *  webClientId. Checking before mount keeps dev builds without Google
 *  credentials clean (the auth hook throws if the platform ID is absent). */
const platformClientId =
  Platform.OS === 'ios' ? googleConfig.iosClientId
  : Platform.OS === 'android' ? googleConfig.androidClientId
  : googleConfig.webClientId;

export const googleSignInAvailable = Boolean(platformClientId);

type Props = {
  /** Called with the token payload when an existing account signs in. */
  onAuthenticated: (data: { accessToken: string; refreshToken?: string; user?: any }) => Promise<void> | void;
  /** Called with {name,email} when the Google email has no account yet —
   *  the caller should route to registration prefilled. */
  onNeedsRegistration: (profile: { name?: string; email?: string }) => void;
  disabled?: boolean;
};

export default function GoogleSignInButton(props: Props) {
  if (!googleSignInAvailable) return null;
  return <GoogleSignInButtonInner {...props} />;
}

function GoogleSignInButtonInner({ onAuthenticated, onNeedsRegistration, disabled }: Props) {
  const { t } = useI18n();
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    ...googleConfig,
    selectAccount: true,
  });
  const [busy, setBusy] = useState(false);
  const handled = useRef(false);

  useEffect(() => {
    if (response?.type !== 'success' || handled.current) return;
    handled.current = true;
    const idToken = (response.params as any)?.id_token;
    if (!idToken) {
      setTimeout(() => setBusy(false), 0);
      return;
    }
    (async () => {
      try {
        const res = unwrap<any>(await api.post('/auth/google', { idToken }));
        if (res?.status === 'authenticated' && res?.accessToken) {
          await onAuthenticated(res);
        } else if (res?.status === 'needs_registration') {
          onNeedsRegistration(res.profile || {});
        }
      } catch {
        // Surfaced as a no-op — the user can retry or use password sign-in.
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  return (
    <Pressable
      style={[styles.button, (disabled || busy || !request) && styles.buttonDisabled]}
      disabled={disabled || busy || !request}
      onPress={async () => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        handled.current = false;
        setBusy(true);
        try {
          await promptAsync();
        } catch {
          setBusy(false);
        }
      }}
      accessibilityRole="button"
      accessibilityLabel={t('googleSignIn')}
    >
      {busy ? (
        <ActivityIndicator color={colors.ink} size="small" />
      ) : (
        <>
          <Ionicons name="logo-google" size={18} color={colors.ink} />
          <Text style={styles.text}>{t('googleSignIn')}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = themedSheet((c) => StyleSheet.create({
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    borderWidth: 1.5, borderColor: c.line, backgroundColor: c.white,
    borderRadius: 16, paddingVertical: 14,
  },
  buttonDisabled: { opacity: 0.55 },
  text: { color: c.ink, fontSize: 15, fontWeight: '800' },
}));
