import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../../src/auth/AuthContext';
import GoogleSignInButton from '../../src/components/GoogleSignInButton';
import { toastApi } from '../../src/components/DialogHost';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

const FEATURES: { icon: string; titleKey: 'welcomeF1Title' | 'welcomeF2Title' | 'welcomeF3Title'; subKey: 'welcomeF1Sub' | 'welcomeF2Sub' | 'welcomeF3Sub' }[] = [
  { icon: 'wallet-outline', titleKey: 'welcomeF1Title', subKey: 'welcomeF1Sub' },
  { icon: 'people-outline', titleKey: 'welcomeF2Title', subKey: 'welcomeF2Sub' },
  { icon: 'shield-checkmark-outline', titleKey: 'welcomeF3Title', subKey: 'welcomeF3Sub' },
];

export default function WelcomeScreen() {
  const { t } = useI18n();
  const { loginWithTokens } = useAuth();

  const go = (route: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(route as any);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Brand hero */}
        <View style={styles.hero}>
          <View style={styles.logoMark}>
            <Ionicons name="leaf" size={44} color={colors.white} />
          </View>
          <Text style={styles.brand}>ChamaManager</Text>
          <Text style={styles.tagline}>{t('welcomeTagline')}</Text>
        </View>

        {/* Value props */}
        <View style={styles.features}>
          {FEATURES.map((f) => (
            <Card key={f.titleKey} style={styles.featureCard}>
              <View style={styles.featureIcon}>
                <Ionicons name={f.icon as any} size={22} color={colors.green} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.featureTitle}>{t(f.titleKey)}</Text>
                <Text style={styles.featureSub}>{t(f.subKey)}</Text>
              </View>
            </Card>
          ))}
        </View>

        {/* CTAs */}
        <View style={styles.ctas}>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => go('/(auth)/register')}
            accessibilityRole="button"
          >
            <Text style={styles.primaryBtnText}>{t('welcomeGetStarted')}</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.white} />
          </Pressable>
          <GoogleSignInButton
            onAuthenticated={async (data) => {
              await loginWithTokens(data);
              toastApi.success(t('loginSuccess'));
              router.replace('/' as any);
            }}
            onNeedsRegistration={(profile) => {
              router.push({ pathname: '/(auth)/register', params: { name: profile?.name || '', email: profile?.email || '' } } as any);
            }}
          />
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => go('/(auth)/login')}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryBtnText}>{t('welcomeSignIn')}</Text>
          </Pressable>
        </View>

        <Pressable
          style={styles.browseLink}
          onPress={() => go('/browse-chamas')}
          accessibilityRole="button"
        >
          <Ionicons name="compass-outline" size={16} color={colors.green} />
          <Text style={styles.browseLinkText}>{t('browseLink')}</Text>
        </Pressable>

        <Text style={styles.footnote}>{t('welcomeFootnote')}</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', gap: 22, paddingVertical: 32 },
  hero: { alignItems: 'center', gap: 10 },
  logoMark: {
    width: 92, height: 92, borderRadius: 30,
    backgroundColor: c.green, alignItems: 'center', justifyContent: 'center',
    shadowColor: c.green, shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  brand: { color: c.ink, fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  tagline: { color: c.muted, fontSize: 16, lineHeight: 24, textAlign: 'center', maxWidth: 300 },
  features: { gap: 12 },
  featureCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  featureIcon: {
    width: 46, height: 46, borderRadius: 14,
    backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center',
  },
  featureTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  featureSub: { color: c.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  ctas: { gap: 12, marginTop: 6 },
  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 16, paddingVertical: 16,
  },
  primaryBtnText: { color: c.white, fontSize: 16, fontWeight: '800' },
  secondaryBtn: {
    alignItems: 'center', borderRadius: 16, paddingVertical: 15,
    borderWidth: 1.5, borderColor: c.line, backgroundColor: c.white,
  },
  secondaryBtnText: { color: c.ink, fontSize: 15, fontWeight: '800' },
  browseLink: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 10,
  },
  browseLinkText: { color: c.green, fontSize: 14, fontWeight: '800' },
  footnote: { color: c.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
}));
