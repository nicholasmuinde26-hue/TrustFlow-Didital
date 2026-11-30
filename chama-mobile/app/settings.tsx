import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../src/components/ScreenHeader';
import { Card, colors, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { useTheme } from '../src/theme/useTheme';
import { useAppSettings, setAppSetting } from '../src/settings/appSettings';
import { appConfirm, toastApi } from '../src/components/DialogHost';
import { Language } from '../src/constants/i18n';
import { ThemeTokens } from '../src/theme/tokens';

function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.section}>{children.toUpperCase()}</Text>;
}

function ToggleRow({
  icon, title, subtitle, value, onChange,
}: {
  icon: string; title: string; subtitle?: string; value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleIcon}>
        <Ionicons name={icon as any} size={18} color={colors.green} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleTitle}>{title}</Text>
        {subtitle ? <Text style={styles.toggleSub}>{subtitle}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={(v) => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onChange(v);
        }}
        trackColor={{ false: colors.line, true: colors.green }}
        thumbColor={colors.white}
        accessibilityLabel={title}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const { t, language, setLanguage } = useI18n();
  const { themeMode, setThemeMode } = useTheme();
  const settings = useAppSettings();

  const confirmThen = async (apply: () => void) => {
    const ok = await appConfirm(t('setConfirmTitle'), t('setConfirmMsg'));
    if (ok) apply();
  };
  const toggle = (key: 'swipeTabs' | 'haptics' | 'showAssistant' | 'appLock', value: boolean) => {
    setAppSetting(key, value);
    toastApi.success(t('setUpdated'));
  };

  const version = Constants.expoConfig?.version || '1.0.0';
  const build = Constants.expoConfig?.ios?.buildNumber
    || Constants.expoConfig?.android?.versionCode
    || '';

  return (
    <Screen>
      <ScreenHeader title={t('settingsTitle')} subtitle={t('settingsSubtitle')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* General — language & theme live here too so members find
            every preference on one screen. */}
        <SectionLabel>{t('setGeneral')}</SectionLabel>
        <Card style={styles.card}>
          <Text style={styles.fieldLabel}>{t('language')}</Text>
          <View style={styles.chipRow}>
            {(['en', 'sw'] as Language[]).map((lang) => {
              const active = language === lang;
              return (
                <Pressable
                  key={lang}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    if (language === lang) return;
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    void confirmThen(() => setLanguage(lang));
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {lang === 'en' ? 'English' : 'Kiswahili'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>{t('theme')}</Text>
          <View style={styles.chipRow}>
            {(['light', 'dark', 'system'] as const).map((mode) => {
              const active = themeMode === mode;
              const label =
                mode === 'light' ? t('themeLight')
                : mode === 'dark' ? t('themeDark')
                : t('themeSystem');
              return (
                <Pressable
                  key={mode}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    if (themeMode === mode) return;
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    void confirmThen(() => setThemeMode(mode));
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Navigation & feedback */}
        <SectionLabel>{t('setNavFeedback')}</SectionLabel>
        <Card style={styles.card}>
          <ToggleRow
            icon="swap-horizontal-outline"
            title={t('setSwipeTabs')}
            subtitle={t('setSwipeTabsSub')}
            value={settings.swipeTabs}
            onChange={(v) => toggle('swipeTabs', v)}
          />
          <View style={styles.divider} />
          <ToggleRow
            icon="phone-portrait-outline"
            title={t('setHaptics')}
            subtitle={t('setHapticsSub')}
            value={settings.haptics}
            onChange={(v) => toggle('haptics', v)}
          />
        </Card>

        {/* Security */}
        <SectionLabel>{t('meSectionSecurity')}</SectionLabel>
        <Card style={styles.card}>
          <ToggleRow
            icon="finger-print-outline"
            title={t('setAppLock')}
            subtitle={t('setAppLockSub')}
            value={settings.appLock}
            onChange={(v) => toggle('appLock', v)}
          />
        </Card>

        {/* Assistant */}
        <SectionLabel>{t('setAssistant')}</SectionLabel>
        <Card style={styles.card}>
          <ToggleRow
            icon="chatbubble-ellipses-outline"
            title={t('setShowAssistant')}
            subtitle={t('setShowAssistantSub')}
            value={settings.showAssistant}
            onChange={(v) => toggle('showAssistant', v)}
          />
        </Card>

        {/* System shortcuts */}
        <SectionLabel>{t('setApp')}</SectionLabel>
        <Card style={styles.card}>
          <Pressable
            style={styles.linkRow}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              void Linking.openSettings();
            }}
            accessibilityRole="button"
          >
            <View style={styles.toggleIcon}>
              <Ionicons name="notifications-outline" size={18} color={colors.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>{t('setNotifications')}</Text>
              <Text style={styles.toggleSub}>{t('setNotificationsSub')}</Text>
            </View>
            <Ionicons name="open-outline" size={16} color={colors.muted} />
          </Pressable>
          <View style={styles.divider} />
          <View style={styles.versionRow}>
            <Text style={styles.toggleTitle}>{t('setVersion')}</Text>
            <Text style={styles.versionText}>
              {version}{build ? ` (${build})` : ''}
            </Text>
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 26 },
  section: { color: c.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1, marginTop: 7 },
  card: { padding: 14, gap: 4 },
  fieldLabel: { color: c.muted, fontSize: 12, fontWeight: '800', marginBottom: 8 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10,
    borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  chipActive: { borderColor: c.green, backgroundColor: c.mint },
  chipText: { color: c.ink, fontSize: 14, fontWeight: '800' },
  chipTextActive: { color: c.green },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  toggleIcon: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center',
  },
  toggleTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  toggleSub: { color: c.muted, fontSize: 12, marginTop: 1, lineHeight: 17 },
  divider: { height: 1, backgroundColor: c.line, marginVertical: 4 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  versionRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 10,
  },
  versionText: { color: c.muted, fontSize: 13, fontWeight: '700' },
}));
