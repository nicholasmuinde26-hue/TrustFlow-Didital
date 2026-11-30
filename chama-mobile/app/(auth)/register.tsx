import { createElement, useState, type ComponentType, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../../src/auth/AuthContext';
import { useI18n } from '../../src/i18n/LanguageContext';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';

function FormHost({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  const Host = (Platform.OS === 'web' ? 'form' : View) as ComponentType<any>;
  return createElement(
    Host,
    {
      onSubmit: Platform.OS === 'web' ? (e: any) => { e.preventDefault(); onSubmit(); } : undefined,
      style: { gap: 16 },
    },
    children,
  );
}

export default function RegisterScreen() {
  const { register, verifyOtp } = useAuth();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ name?: string; email?: string }>();
  const [name, setName] = useState(String(params.name || ''));
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(String(params.email || ''));
  const [password, setPassword] = useState('');
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [busy, setBusy] = useState(false);

  const identifier = channel === 'email' ? email.trim() : phone.trim();

  async function submitDetails() {
    if (!name.trim() || !identifier || password.length < 6) {
      return appAlert(t('regErrTitle'), t('regErrMissing'));
    }
    setBusy(true);
    try {
      const result = await register({
        name: name.trim(),
        phone: phone.trim(),
        password,
        email: email.trim() || undefined,
        channel,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setOtp(result?.demoAutofill && result?.devOtp ? String(result.devOtp) : '');
      setStep('otp');
      appAlert(t('loginCodeSent'), t('regCodeSent'));
    } catch (error: any) {
      appAlert(t('regErrTitle'), error?.response?.data?.message || error?.message || t('loginErrSigninFallback'));
    } finally { setBusy(false); }
  }

  async function submitOtp() {
    if (otp.trim().length < 4) return appAlert(t('loginErrCode'), t('loginErrCodeHint'));
    setBusy(true);
    try {
      await verifyOtp(identifier, otp.trim(), channel);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('regSuccess'));
      // Fresh accounts have no workspace yet — the onboarding hub handles
      // joining an existing group or requesting a new one.
      router.replace('/(auth)/onboarding' as any);
    } catch (error: any) {
      appAlert(t('loginErrCodeTitle'), error?.response?.data?.message || error?.message || t('loginErrCodeFallback'));
    } finally { setBusy(false); }
  }

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()} style={styles.backRow} accessibilityRole="button">
            <Ionicons name="chevron-back" size={20} color={colors.green} />
            <Text style={styles.backText}>{t('regBack')}</Text>
          </Pressable>

          <Text style={styles.title}>{step === 'otp' ? t('regVerifyTitle') : t('regTitle')}</Text>
          <Text style={styles.subtitle}>
            {step === 'otp' ? t('regVerifySub', { identifier }) : t('regSubtitle')}
          </Text>

          <Card style={styles.card}>
            {step === 'details' ? (
              <FormHost onSubmit={submitDetails}>
                <Field label={t('regFieldName')} value={name} onChangeText={setName} placeholder={t('regNamePlaceholder')} textContentType="name" autoComplete="name" />
                <Field label={t('regFieldPhone')} value={phone} onChangeText={setPhone} placeholder="0712 345 678" keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" />
                <Field label={t('regFieldEmail')} value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
                <Field label={t('regFieldPassword')} value={password} onChangeText={setPassword} placeholder={t('loginPasswordPlaceholder')} secureTextEntry textContentType="newPassword" autoComplete="new-password" />

                <View style={styles.channelRow}>
                  {(['sms', 'email'] as const).map((c) => (
                    <Pressable
                      key={c}
                      style={[styles.channelChip, channel === c && styles.channelChipActive]}
                      onPress={() => setChannel(c)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: channel === c }}
                    >
                      <Ionicons
                        name={c === 'sms' ? 'chatbubble-ellipses-outline' : 'mail-outline'}
                        size={15}
                        color={channel === c ? colors.green : colors.muted}
                      />
                      <Text style={[styles.channelText, channel === c && styles.channelTextActive]}>
                        {c === 'sms' ? t('regChannelSms') : t('regChannelEmail')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.channelHint}>
                  {channel === 'sms' ? t('regChannelSmsHint') : t('regChannelEmailHint')}
                </Text>

                <PrimaryButton title={t('regCreateAccount')} onPress={submitDetails} loading={busy} />
              </FormHost>
            ) : (
              <FormHost onSubmit={submitOtp}>
                <Field label={t('loginFieldOtp')} value={otp} onChangeText={setOtp} placeholder={t('loginOtpPlaceholder')} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete={Platform.OS === 'web' ? 'one-time-code' : 'sms-otp'} importantForAutofill="yes" autoCorrect={false} />
                <PrimaryButton title={t('loginVerifySignin')} onPress={submitOtp} loading={busy} />
                <Text onPress={() => setStep('details')} style={styles.backAction}>{t('loginDifferentAccount')}</Text>
              </FormHost>
            )}
          </Card>

          <Text style={styles.footnote}>{t('regFootnote')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', gap: 16, paddingBottom: 32 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 6 },
  backText: { color: c.green, fontSize: 15, fontWeight: '800' },
  title: { color: c.ink, fontSize: 26, fontWeight: '900', letterSpacing: -0.4 },
  subtitle: { color: c.muted, fontSize: 15, lineHeight: 22 },
  card: { marginTop: 8, gap: 16 },
  channelRow: { flexDirection: 'row', gap: 10 },
  channelChip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  channelChipActive: { borderColor: c.green, backgroundColor: c.mint },
  channelText: { color: c.ink, fontSize: 14, fontWeight: '800' },
  channelTextActive: { color: c.green },
  channelHint: { color: c.muted, fontSize: 12, marginTop: -8 },
  backAction: { color: c.muted, fontSize: 14, fontWeight: '700', textAlign: 'center', padding: 8 },
  footnote: { textAlign: 'center', color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 6 },
}));
