import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Linking, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../src/components/ScreenHeader';
import ContactSupportSheet from '../src/components/ContactSupportSheet';
import { IconChip, SectionHeader, CHIP_TONES, type ChipTone, RADIUS } from '../src/components/kit';
import { colors, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { useTheme } from '../src/theme/useTheme';
import { useAuth } from '../src/auth/AuthContext';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useAppSettings, setAppSetting, type AppSettings } from '../src/settings/appSettings';
import { useOfflineQueue } from '../src/offline/useOfflineQueue';
import { appAlert, appConfirm, toastApi } from '../src/components/DialogHost';
import { Language } from '../src/constants/i18n';
import { ThemeTokens } from '../src/theme/tokens';

const TERMS_URL = 'https://trust-flow-didital.vercel.app/terms';
const PRIVACY_URL = 'https://trust-flow-didital.vercel.app/privacy';

// ── Row primitives (mockup .rw / .sw) ──────────────────────────────────────

function SettingRow({ icon, tone = 'green', title, subtitle, value, onPress, trailing, danger }: {
  icon: keyof typeof Ionicons.glyphMap;
  tone?: ChipTone;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  danger?: boolean;
}) {
  const body = (
    <>
      <IconChip icon={icon} tone={danger ? 'red' : tone} size={18} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowTitle, danger && { color: CHIP_TONES.red.fg }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.rowSub} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {trailing ?? (onPress ? <Ionicons name="chevron-forward" size={18} color="#4F6455" /> : null)}
    </>
  );
  const rowStyle = [styles.row];
  return onPress ? (
    <Pressable
      style={({ pressed }) => [...rowStyle, pressed && { backgroundColor: '#F3F9F4' }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
    >
      {body}
    </Pressable>
  ) : (
    <View style={rowStyle}>{body}</View>
  );
}

function ToggleRow({ icon, tone = 'green', title, subtitle, value, onChange }: {
  icon: keyof typeof Ionicons.glyphMap;
  tone?: ChipTone;
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Pressable
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        onPress={() => onChange(!value)}
        accessibilityRole="switch"
        accessibilityState={{ checked: value }}
        accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      >
        <IconChip icon={icon} tone={tone} size={18} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={styles.rowSub} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
      </Pressable>
      <Switch
        value={value}
        onValueChange={(v) => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onChange(v);
        }}
        trackColor={{ false: colors.line, true: '#0F7A2A' }}
        thumbColor={colors.white}
        accessibilityLabel={title}
      />
    </View>
  );
}

// ── Bottom-sheet option picker (language / theme) ──────────────────────────

function OptionSheet({ visible, title, options, value, onSelect, onClose }: {
  visible: boolean;
  title: string;
  options: { key: string; label: string; icon?: keyof typeof Ionicons.glyphMap }[];
  value: string;
  onSelect: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheetCard}>
        <Text style={styles.sheetTitle}>{title}</Text>
        {options.map((opt) => {
          const active = opt.key === value;
          return (
            <Pressable
              key={opt.key}
              style={({ pressed }) => [styles.sheetOption, pressed && { backgroundColor: '#F3F9F4' }]}
              onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onSelect(opt.key); onClose(); }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              {opt.icon ? <Ionicons name={opt.icon} size={18} color={active ? '#0F6B26' : '#4F6455'} /> : null}
              <Text style={[styles.sheetOptionText, active && { color: '#0F6B26', fontWeight: '800' }]}>{opt.label}</Text>
              {active ? <Ionicons name="checkmark" size={18} color="#0F6B26" /> : null}
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

// ── Screen ─────────────────────────────────────────────────────────────────

export default function SettingsScreen() {
  const { t, language, setLanguage } = useI18n();
  const { themeMode, setThemeMode } = useTheme();
  const { logout } = useAuth();
  const { type: workspaceType } = useWorkspace();
  const settings = useAppSettings();
  const queue = useOfflineQueue();

  const [langSheet, setLangSheet] = useState(false);
  const [themeSheet, setThemeSheet] = useState(false);
  const [mpesaSheet, setMpesaSheet] = useState(false);
  const [mpesaDraft, setMpesaDraft] = useState('');
  const [contactOpen, setContactOpen] = useState(false);

  const version = Constants.expoConfig?.version || '1.0.0';
  const build = Constants.expoConfig?.ios?.buildNumber
    || Constants.expoConfig?.android?.versionCode
    || '';

  const tap = async (fn: () => void) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    fn();
  };
  const toggle = (key: keyof AppSettings, value: boolean) => setAppSetting(key, value);

  const pendingQueue = queue.filter((a) => a.status === 'pending' || a.status === 'failed');
  const queueValue = pendingQueue.length > 0 ? String(pendingQueue.length) : undefined;

  const showQueue = async () => {
    if (pendingQueue.length === 0) {
      appAlert(t('setOfflineReq'), t('setOfflineEmpty'));
      return;
    }
    const lines = pendingQueue.slice(0, 8).map((a) => `• ${a.label}`).join('\n');
    await appAlert(
      t('setOfflineReq'),
      `${lines}${pendingQueue.length > 8 ? `\n… +${pendingQueue.length - 8}` : ''}\n\n${t('setOfflineHint')}`
    );
  };

  const openMpesaSheet = () => {
    setMpesaDraft(settings.defaultMpesaPhone || '');
    setMpesaSheet(true);
  };

  const saveMpesa = async () => {
    const phone = mpesaDraft.replace(/[\s-]/g, '');
    if (phone && !/^\+?\d{9,13}$/.test(phone)) {
      appAlert(t('regErrTitle'), t('mpesaInvalid'));
      return;
    }
    setAppSetting('defaultMpesaPhone', phone);
    setMpesaSheet(false);
    toastApi.success(t('setUpdated'));
  };

  const signOut = async () => {
    const ok = await appConfirm(t('signOutTitle'), t('signOutMsg'), {
      confirmText: t('signOutYes'),
      cancelText: t('cancel'),
      danger: true,
    });
    if (!ok) return;
    try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); } catch {}
    await logout();
    router.replace('/(auth)/login');
  };

  const deleteAccount = async () => {
    const ok = await appConfirm(t('setDeleteAccount'), t('setDeleteConfirm'), {
      confirmText: t('setDeleteRequest'),
      cancelText: t('cancel'),
      danger: true,
    });
    if (ok) setContactOpen(true);
  };

  const langLabel = language === 'en' ? 'English' : 'Kiswahili';
  const themeLabel =
    themeMode === 'light' ? t('themeLight')
    : themeMode === 'dark' ? t('themeDark')
    : t('themeSystem');

  return (
    <Screen>
      <ScreenHeader title={t('settingsTitle')} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {/* Security and privacy */}
          <SectionHeader title={t('setSecPrivacy')} />
          <View style={styles.card}>
            <ToggleRow icon="lock-closed" title={t('setAppLock')} subtitle={t('setAppLockSub')} value={settings.appLock} onChange={(v) => toggle('appLock', v)} />
            <View style={styles.rowDivider} />
            <ToggleRow icon="eye-off" title={t('setHideBalances')} subtitle={t('setHideBalancesSub')} value={settings.maskBalancesDefault} onChange={(v) => toggle('maskBalancesDefault', v)} />
            <View style={styles.rowDivider} />
            {workspaceType !== 'burial-chama' && (
              <>
                <SettingRow icon="keypad" tone="teal" title={t('setWalletPinRow')} subtitle={t('setWalletPinRowSub')} onPress={() => tap(() => router.push('/wallet-pin' as any))} />
                <View style={styles.rowDivider} />
              </>
            )}
            <SettingRow icon="phone-portrait" tone="teal" title={t('meDevicesTitle')} subtitle={t('meDevicesSub')} onPress={() => tap(() => router.push('/devices' as any))} />
            <View style={styles.rowDivider} />
            <SettingRow icon="id-card" tone="teal" title={t('setKycRow')} subtitle={t('setKycRowSub')} onPress={() => tap(() => router.push('/kyc' as any))} />
          </View>

          {/* Notifications */}
          <SectionHeader title={t('setNotifSection')} />
          <View style={styles.card}>
            <SettingRow icon="notifications" tone="teal" title={t('setAlertsChannels')} subtitle={t('setAlertsChannelsSub')} onPress={() => tap(() => router.push('/notification-preferences' as any))} />
            <View style={styles.rowDivider} />
            <SettingRow icon="moon" tone="teal" title={t('setQuietHours')} subtitle={t('setQuietHoursSub')} onPress={() => tap(() => router.push('/notification-preferences' as any))} />
            <View style={styles.rowDivider} />
            <SettingRow icon="lock-open" tone="teal" title={t('setPhonePerms')} subtitle={t('setPhonePermsSub')} onPress={() => tap(() => { void Linking.openSettings(); })} />
          </View>

          {/* Appearance and language */}
          <SectionHeader title={t('setAppearance')} />
          <View style={styles.card}>
            <SettingRow icon="globe" tone="amber" title={t('language')} value={langLabel} onPress={() => setLangSheet(true)} />
            <View style={styles.rowDivider} />
            <SettingRow icon="contrast" tone="amber" title={t('theme')} value={themeLabel} onPress={() => setThemeSheet(true)} />
            <View style={styles.rowDivider} />
            <SettingRow icon="text" tone="amber" title={t('setTextSize')} subtitle={t('setTextSizeSub')} value={t('setTextSizeSystem')} />
          </View>

          {/* Preferences */}
          <SectionHeader title={t('setPreferences')} />
          <View style={styles.card}>
            <ToggleRow icon="phone-portrait" title={t('setHaptics')} subtitle={t('setHapticsSub')} value={settings.haptics} onChange={(v) => toggle('haptics', v)} />
            <View style={styles.rowDivider} />
            <ToggleRow icon="swap-horizontal" title={t('setSwipeTabs')} subtitle={t('setSwipeTabsSub')} value={settings.swipeTabs} onChange={(v) => toggle('swipeTabs', v)} />
            <View style={styles.rowDivider} />
            <ToggleRow icon="sparkles" title={t('setShowAssistant')} subtitle={t('setShowAssistantSub')} value={settings.showAssistant} onChange={(v) => toggle('showAssistant', v)} />
          </View>

          {/* Payments and data */}
          <SectionHeader title={t('setPaymentsData')} />
          <View style={styles.card}>
            <SettingRow
              icon="card"
              tone="teal"
              title={t('setDefaultMpesa')}
              subtitle={t('setDefaultMpesaSub')}
              value={settings.defaultMpesaPhone || undefined}
              onPress={openMpesaSheet}
            />
            <View style={styles.rowDivider} />
            <SettingRow icon="receipt" tone="teal" title={t('setReceipts')} subtitle={t('setReceiptsSub')} onPress={() => tap(() => router.push('/statements' as any))} />
            <View style={styles.rowDivider} />
            <SettingRow icon="cloud-offline" tone="teal" title={t('setOfflineReq')} subtitle={t('setOfflineReqSub')} value={queueValue} onPress={() => { void tap(showQueue); }} />
          </View>

          {/* About */}
          <SectionHeader title={t('setAbout')} />
          <View style={styles.card}>
            <SettingRow icon="information-circle" title={t('setVersion')} value={`${version}${build ? ` (${build})` : ''}`} />
            <View style={styles.rowDivider} />
            <SettingRow icon="document-text" title={t('setTerms')} onPress={() => tap(() => { void Linking.openURL(TERMS_URL); })} />
            <View style={styles.rowDivider} />
            <SettingRow icon="shield-checkmark" title={t('setPrivacy')} onPress={() => tap(() => { void Linking.openURL(PRIVACY_URL); })} />
            <View style={styles.rowDivider} />
            <SettingRow icon="code-slash" title={t('setLicences')} onPress={() => tap(() => setContactOpen(true))} />
            <View style={styles.rowDivider} />
            <SettingRow icon="help-circle" title={t('setContactSupport')} onPress={() => tap(() => setContactOpen(true))} />
          </View>

          {/* Account */}
          <SectionHeader title={t('setAccount')} />
          <View style={styles.card}>
            <SettingRow icon="log-out" title={t('meSignOut')} subtitle={t('setSignOutSub')} onPress={() => { void signOut(); }} />
            <View style={styles.rowDivider} />
            <SettingRow icon="trash" title={t('setDeleteAccount')} subtitle={t('setDeleteAccountSub')} danger onPress={() => { void deleteAccount(); }} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <OptionSheet
        visible={langSheet}
        title={t('language')}
        value={language}
        onClose={() => setLangSheet(false)}
        options={[
          { key: 'en', label: 'English', icon: 'flag' },
          { key: 'sw', label: 'Kiswahili', icon: 'flag' },
        ]}
        onSelect={(key) => setLanguage(key as Language)}
      />
      <OptionSheet
        visible={themeSheet}
        title={t('theme')}
        value={themeMode}
        onClose={() => setThemeSheet(false)}
        options={[
          { key: 'light', label: t('themeLight'), icon: 'sunny' },
          { key: 'dark', label: t('themeDark'), icon: 'moon' },
          { key: 'system', label: t('themeSystem'), icon: 'phone-portrait' },
        ]}
        onSelect={(key) => setThemeMode(key as 'light' | 'dark' | 'system')}
      />

      {/* Default M-Pesa number sheet */}
      <Modal visible={mpesaSheet} transparent animationType="fade" onRequestClose={() => setMpesaSheet(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setMpesaSheet(false)} accessibilityLabel="Close" />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>{t('setDefaultMpesa')}</Text>
            <Text style={styles.sheetSub}>{t('setDefaultMpesaSub')}</Text>
            <TextInput
              style={styles.sheetInput}
              value={mpesaDraft}
              onChangeText={setMpesaDraft}
              placeholder="0712 345 678"
              placeholderTextColor="#4F6455"
              keyboardType="phone-pad"
              autoFocus
            />
            <View style={styles.sheetActions}>
              <Pressable style={styles.sheetCancel} onPress={() => setMpesaSheet(false)} accessibilityRole="button">
                <Text style={styles.sheetCancelText}>{t('cancel')}</Text>
              </Pressable>
              <Pressable style={styles.sheetSave} onPress={() => { void saveMpesa(); }} accessibilityRole="button">
                <Text style={styles.sheetSaveText}>{t('done')}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ContactSupportSheet visible={contactOpen} onClose={() => setContactOpen(false)} />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 10, paddingBottom: 30 },
  card: {
    backgroundColor: c.white, borderRadius: RADIUS.lg, overflow: 'hidden',
    shadowColor: '#0A3F22', shadowOpacity: 0.07, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 10, paddingHorizontal: 14, minHeight: 60,
  },
  rowTitle: { color: '#0A3F22', fontSize: 15, fontWeight: '600' },
  rowSub: { color: '#4F6455', fontSize: 12.5, lineHeight: 17, marginTop: 1 },
  rowValue: { color: '#4F6455', fontSize: 14, fontWeight: '500' },
  rowDivider: { height: 1, backgroundColor: '#E8F0EA', marginLeft: 62 },
  sheetBackdrop: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(10,63,34,0.45)',
  },
  sheetCard: {
    position: 'absolute', left: 12, right: 12, bottom: 24,
    backgroundColor: c.white, borderRadius: RADIUS.lg, padding: 16,
  },
  sheetTitle: { color: '#0A3F22', fontSize: 17, fontWeight: '800', marginBottom: 4 },
  sheetSub: { color: '#4F6455', fontSize: 13, marginBottom: 12, lineHeight: 18 },
  sheetOption: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 10, borderRadius: 12, minHeight: 48,
  },
  sheetOptionText: { flex: 1, color: '#0A3F22', fontSize: 15, fontWeight: '600' },
  sheetInput: {
    borderWidth: 1, borderColor: '#E8F0EA', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: '#0A3F22',
    backgroundColor: '#F3F9F4', marginBottom: 12,
  },
  sheetActions: { flexDirection: 'row', gap: 10 },
  sheetCancel: {
    flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#F3F9F4',
  },
  sheetCancelText: { color: '#0A3F22', fontSize: 15, fontWeight: '700' },
  sheetSave: {
    flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#0F7A2A',
  },
  sheetSaveText: { color: '#fff', fontSize: 15, fontWeight: '700' },
}));
