import { createElement, useState, type ComponentType, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../../src/auth/AuthContext';
import GoogleSignInButton, { googleSignInAvailable } from '../../src/components/GoogleSignInButton';
import { useI18n } from '../../src/i18n/LanguageContext';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { BrandIcon } from '../../src/components/BrandLogo';
import { ThemeTokens } from '../../src/theme/tokens';

function LoginForm({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  const FormHost = (Platform.OS === 'web' ? 'form' : View) as ComponentType<any>;
  return createElement(
    FormHost,
    {
      onSubmit: Platform.OS === 'web' ? (event: any) => { event.preventDefault(); onSubmit(); } : undefined,
      style: Platform.OS === 'web'
        ? { display: 'flex', flexDirection: 'column', gap: 16 }
        : { gap: 16 },
    },
    children,
  );
}

export default function LoginScreen() {
  const { login, sendOtp, verifyOtp, loginWithTokens } = useAuth();
  const { t } = useI18n();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');
  const [busy, setBusy] = useState(false);

  async function submitCredentials() {
    if (!identifier.trim() || !password) return appAlert(t('loginErrTitle'), t('loginErrMissing'));
    setBusy(true);
    try {
      const result = await login(identifier.trim(), password, channel);
      if (result?.otpRequired === false && result?.accessToken) {
        await verifyOtp(identifier.trim(), result.otpCode, channel);
        toastApi.success(t('loginSuccess'));
        router.replace('/(tabs)');
        return;
      }
      setChannel(result?.channel === 'email' ? 'email' : 'sms');
      setOtp(result?.demoAutofill && result?.devOtp ? String(result.devOtp) : '');
      setStep('otp');
      appAlert(t('loginCodeSent'), result?.message || t('loginCodeSentFallback'));
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || '';
      // Provisioned accounts (member added by phone, admin-created, USSD)
      // have no password — fall back to OTP sign-in automatically instead
      // of dead-ending on the password error.
      if (/not set up a password/i.test(message)) {
        await submitOtpOnly();
        return;
      }
      appAlert(t('loginErrSignin'), message || t('loginErrSigninFallback'));
    } finally { setBusy(false); }
  }

  async function submitOtp(code?: string) {
    // onPress handlers pass a gesture event — only trust a real string.
    const value = String(typeof code === 'string' ? code : otp).replace(/\D/g, '').trim();
    if (value.length < 4) return appAlert(t('loginErrCode'), t('loginErrCodeHint'));
    setBusy(true);
    try { await verifyOtp(identifier.trim(), value, channel); toastApi.success(t('loginSuccess')); router.replace('/(tabs)'); }
    catch (error: any) { appAlert(t('loginErrCodeTitle'), error?.response?.data?.message || error?.message || t('loginErrCodeFallback')); }
    finally { setBusy(false); }
  }

  // Passwordless sign-in: phone/email -> OTP code, no password. This is
  // also the ONLY way in for accounts created without one (the new
  // phone-first registration never sets a password).
  async function submitOtpOnly() {
    if (!identifier.trim()) return appAlert(t('loginErrTitle'), t('loginErrMissing'));
    setBusy(true);
    try {
      const result = await sendOtp(identifier.trim(), channel);
      setChannel(result?.channel === 'email' ? 'email' : 'sms');
      setOtp(result?.demoAutofill && result?.devOtp ? String(result.devOtp) : '');
      setStep('otp');
      appAlert(t('loginCodeSent'), result?.message || t('loginCodeSentFallback'));
    } catch (error: any) {
      appAlert(t('loginErrSignin'), error?.response?.data?.message || error?.message || t('loginErrSigninFallback'));
    } finally { setBusy(false); }
  }

  async function resend() {
    setBusy(true);
    try {
      const result = await sendOtp(identifier.trim(), channel);
      if (result?.demoAutofill && result?.devOtp) setOtp(String(result.devOtp));
      appAlert(t('loginCodeSentTitle'), t('loginCodeSentMsg'));
    }
    catch (error: any) { appAlert(t('loginErrSendTitle'), error?.response?.data?.message || t('loginErrSendFallback')); }
    finally { setBusy(false); }
  }

  return (
    <Screen style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()} style={styles.backRow} accessibilityRole="button">
            <Ionicons name="chevron-back" size={20} color={colors.green} />
            <Text style={styles.backText}>{t('regBack')}</Text>
          </Pressable>

          <View style={styles.brand}>
            <BrandIcon size={44} style={{ borderRadius: 12 }} />
            <Text style={styles.brandName}>VeriCircle</Text>
          </View>
          <Text style={styles.title}>{step === 'otp' ? t('loginVerify') : t('loginWelcome')}</Text>
          <Text style={styles.subtitle}>
            {step === 'otp' ? t('loginSubtitleOtp', { identifier }) : t('loginSubtitle')}
          </Text>

          <Card style={styles.card}>
            {step === 'credentials' ? (
              <LoginForm onSubmit={submitCredentials}>
                <Field label={t('loginFieldIdentifier')} value={identifier} onChangeText={setIdentifier} placeholder="0712 345 678" keyboardType="email-address" textContentType="username" autoComplete="username" />
                <Field label={t('loginFieldPassword')} value={password} onChangeText={setPassword} placeholder={t('loginPasswordPlaceholder')} secureTextEntry textContentType="password" autoComplete="current-password" />

                <View style={styles.channelRow}>
                  {(['sms', 'email'] as const).map((c) => (
                    <Pressable
                      key={c}
                      style={[styles.channelChip, channel === c && styles.channelChipActive]}
                      onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setChannel(c); }}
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

                <PrimaryButton title={t('loginContinue')} onPress={submitCredentials} loading={busy} />
                <Pressable onPress={submitOtpOnly} disabled={busy} accessibilityRole="button">
                  <Text style={styles.secondaryAction}>{t('loginCodeOnly')}</Text>
                </Pressable>
                {googleSignInAvailable && (
                  <>
                    <View style={styles.dividerRow}>
                      <View style={styles.dividerLine} />
                      <Text style={styles.dividerText}>{t('orDivider')}</Text>
                      <View style={styles.dividerLine} />
                    </View>
                    <GoogleSignInButton
                      disabled={busy}
                      onAuthenticated={async (data) => {
                        await loginWithTokens(data);
                        toastApi.success(t('loginSuccess'));
                        router.replace('/' as any);
                      }}
                      onNeedsRegistration={(profile) => {
                        router.push({ pathname: '/(auth)/register', params: { name: profile?.name || '', email: profile?.email || '' } } as any);
                      }}
                    />
                  </>
                )}
              </LoginForm>
            ) : (
              <LoginForm onSubmit={submitOtp}>
                <Field label={t('loginFieldOtp')} value={otp} onChangeText={(v) => { setOtp(v); if (v.replace(/\D/g, '').length === 6) submitOtp(v); }} placeholder={t('loginOtpPlaceholder')} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete={Platform.OS === 'web' ? 'one-time-code' : 'sms-otp'} importantForAutofill="yes" autoCorrect={false} />
                <PrimaryButton title={t('loginVerifySignin')} onPress={() => submitOtp()} loading={busy} />
                <Text onPress={resend} style={styles.secondaryAction}>{t('loginResend')}</Text>
                <Text onPress={() => setStep('credentials')} style={styles.backAction}>{t('loginDifferentAccount')}</Text>
              </LoginForm>
            )}
          </Card>

          {step === 'credentials' && (
            <Pressable
              onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push('/(auth)/register' as any); }}
              style={styles.registerRow}
              accessibilityRole="button"
            >
              <Text style={styles.registerText}>
                {t('loginNoAccount')} <Text style={styles.registerLink}>{t('loginCreateAccount')}</Text>
              </Text>
            </Pressable>
          )}

          <Text style={styles.footnote}>{t('loginFootnote')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  screen: { paddingTop: 8 },
  content: { flexGrow: 1, justifyContent: 'center', gap: 16, paddingBottom: 32 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 6 },
  backText: { color: c.green, fontSize: 15, fontWeight: '800' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  brandName: { fontSize: 18, fontWeight: '900', color: c.ink },
  title: { color: c.ink, fontSize: 26, fontWeight: '900', letterSpacing: -0.4 },
  subtitle: { color: c.muted, fontSize: 15, lineHeight: 22, marginTop: -8 },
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
  secondaryAction: { color: c.green, fontSize: 15, fontWeight: '800', textAlign: 'center', padding: 10 },
  backAction: { color: c.muted, fontSize: 14, fontWeight: '700', textAlign: 'center', padding: 8 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: c.line },
  dividerText: { color: c.muted, fontSize: 12, fontWeight: '700' },
  registerRow: { alignItems: 'center', paddingVertical: 6 },
  registerText: { color: c.muted, fontSize: 14 },
  registerLink: { color: c.green, fontWeight: '800' },
  footnote: { textAlign: 'center', color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 6 },
}));
