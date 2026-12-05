import { createElement, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '@/src/api/client';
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

// Kenyan phone normalization — same rules as the web register page.
function normalizeKenyanPhone(raw: string) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00254')) d = d.slice(2);
  if (d.startsWith('0')) d = `254${d.slice(1)}`;
  if (/^[17]\d{8}$/.test(d)) d = `254${d}`;
  return d;
}
const isKenyanPhone = (p: string) => /^254[17]\d{8}$/.test(p);

const RESEND_SECONDS = 30;

const INTENTS = [
  { id: 'invited', icon: 'mail-open-outline' as const },
  { id: 'join', icon: 'people-outline' as const },
  { id: 'create', icon: 'sparkles-outline' as const },
  { id: 'personal', icon: 'wallet-outline' as const },
];

export default function RegisterScreen() {
  const { sendOtp, verifyOtp, completeProfile } = useAuth();
  const { t } = useI18n();
  // Google sign-in hands us a name/email to prefill the profile step.
  const params = useLocalSearchParams<{ name?: string }>();
  const [step, setStep] = useState<'phone' | 'otp' | 'profile' | 'invite'>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [channel, setChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [needsProfile, setNeedsProfile] = useState(false);
  const [profile, setProfile] = useState({ name: String(params.name || ''), birthYear: '', intent: '' });
  const [invitations, setInvitations] = useState<any[]>([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  function applySendResult(result: any) {
    if (result?.phone) setPhone(result.phone);
    if (result?.channel === 'whatsapp') setChannel('whatsapp');
    setNeedsProfile(Boolean(result?.needsProfile));
    // Prefill (don't skip) the name — a provisioned member confirms or
    // corrects what the admin typed.
    if (result?.profileName) {
      setProfile((p) => (p.name.trim() ? p : { ...p, name: result.profileName }));
    }
    if (result?.demoAutofill && result?.devOtp) setOtp(String(result.devOtp));
    setResendIn(RESEND_SECONDS);
  }

  async function submitPhone() {
    const formatted = normalizeKenyanPhone(phoneInput);
    if (!isKenyanPhone(formatted)) {
      return appAlert(t('regErrTitle'), 'Enter a valid Kenyan phone number, e.g. 0712 345 678.');
    }
    setBusy(true);
    try {
      const result = await sendOtp(formatted, channel);
      setPhone(formatted);
      applySendResult(result);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep('otp');
    } catch (error: any) {
      appAlert(t('regErrTitle'), error?.response?.data?.message || error?.message || t('loginErrSigninFallback'));
    } finally { setBusy(false); }
  }

  async function submitOtp(code?: string) {
    const value = String(typeof code === 'string' ? code : otp).replace(/\D/g, '').trim();
    if (value.length !== 6) return appAlert(t('loginErrCode'), t('loginErrCodeHint'));
    setBusy(true);
    try {
      await verifyOtp(phone, value, channel);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (needsProfile) {
        setStep('profile');
      } else {
        await routeAfterAuth();
      }
    } catch (error: any) {
      appAlert(t('loginErrCodeTitle'), error?.response?.data?.message || error?.message || t('loginErrCodeFallback'));
      setOtp('');
    } finally { setBusy(false); }
  }

  async function resend() {
    if (resendIn > 0) return;
    setBusy(true);
    try {
      const result = await sendOtp(phone, channel);
      applySendResult(result);
      appAlert(t('loginCodeSentTitle'), t('loginCodeSentMsg'));
    } catch (error: any) {
      appAlert(t('loginErrSendTitle'), error?.response?.data?.message || t('loginErrSendFallback'));
    } finally { setBusy(false); }
  }

  async function submitProfile() {
    if (profile.name.trim().length < 2) return appAlert(t('regErrTitle'), t('regNameRequired'));
    if (!profile.birthYear) return appAlert(t('regErrTitle'), t('regBirthYearRequired'));
    setBusy(true);
    try {
      await completeProfile({
        name: profile.name.trim(),
        birthYear: Number(profile.birthYear),
        intent: profile.intent || undefined,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await routeAfterAuth();
    } catch (error: any) {
      appAlert(t('regErrTitle'), error?.response?.data?.message || error?.message || t('loginErrSigninFallback'));
    } finally { setBusy(false); }
  }

  // After the account is verified: phone-bound invitations addressed to
  // this number get an accept step; everything else lands on onboarding
  // (which routes workspace-less users to Personal Space).
  async function routeAfterAuth() {
    try {
      const res = await api.get('/chama-invitations/mine/invitations');
      const list: any = unwrap<any>(res);
      const invitations = Array.isArray(list) ? list : (list?.invitations || []);
      if (invitations.length > 0) {
        setInvitations(invitations);
        setStep('invite');
        return;
      }
    } catch {
      // Invitations are best-effort — never block sign-up on them.
    }
    toastApi.success(t('regSuccess'));
    router.replace('/(auth)/onboarding' as any);
  }

  async function respondToInvite(invitationId: string, action: 'accept' | 'decline') {
    setInviteBusy(true);
    try {
      await api.patch(`/chama-invitations/${invitationId}/respond`, { action });
      toastApi.success(t('regSuccess'));
      router.replace('/(auth)/onboarding' as any);
    } catch (error: any) {
      appAlert(t('regErrTitle'), error?.response?.data?.message || error?.message || t('loginErrSigninFallback'));
      setInviteBusy(false);
    }
  }

  const title =
    step === 'phone' ? t('regPhoneTitle')
    : step === 'otp' ? t('regVerifyTitle')
    : step === 'profile' ? t('regProfileTitle')
    : t('regInviteTitle');

  const subtitle =
    step === 'phone' ? t('regPhoneSub')
    : step === 'otp' ? t('regVerifySub', { identifier: phone })
    : step === 'profile' ? t('regProfileSub')
    : t('regInviteSub');

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()} style={styles.backRow} accessibilityRole="button">
            <Ionicons name="chevron-back" size={20} color={colors.green} />
            <Text style={styles.backText}>{t('regBack')}</Text>
          </Pressable>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          <Card style={styles.card}>
            {step === 'phone' ? (
              <FormHost onSubmit={submitPhone}>
                <Field
                  label={t('regFieldPhone')}
                  value={phoneInput}
                  onChangeText={setPhoneInput}
                  placeholder="0712 345 678"
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel"
                  autoFocus
                />
                <View style={styles.channelRow}>
                  {(['sms', 'whatsapp'] as const).map((c) => (
                    <Pressable
                      key={c}
                      style={[styles.channelChip, channel === c && styles.channelChipActive]}
                      onPress={() => setChannel(c)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: channel === c }}
                    >
                      <Ionicons
                        name={c === 'sms' ? 'chatbubble-ellipses-outline' : 'logo-whatsapp'}
                        size={15}
                        color={channel === c ? colors.green : colors.muted}
                      />
                      <Text style={[styles.channelText, channel === c && styles.channelTextActive]}>
                        {c === 'sms' ? t('regChannelSms') : t('regChannelWhatsapp')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.channelHint}>
                  {channel === 'sms' ? t('regChannelSmsHint') : 'We will WhatsApp a one-time code to your phone'}
                </Text>
                <PrimaryButton title={t('regSendCode')} onPress={submitPhone} loading={busy} />
              </FormHost>
            ) : step === 'otp' ? (
              <FormHost onSubmit={() => submitOtp()}>
                <Field
                  label={t('loginFieldOtp')}
                  value={otp}
                  onChangeText={(v) => { setOtp(v); if (String(v).replace(/\D/g, '').length === 6) submitOtp(v); }}
                  placeholder={t('loginOtpPlaceholder')}
                  keyboardType="number-pad"
                  maxLength={6}
                  textContentType="oneTimeCode"
                  autoComplete={Platform.OS === 'web' ? 'one-time-code' : 'sms-otp'}
                  importantForAutofill="yes"
                  autoCorrect={false}
                />
                <PrimaryButton title={t('loginVerifySignin')} onPress={() => submitOtp()} loading={busy} />
                <Pressable onPress={resend} disabled={resendIn > 0 || busy} accessibilityRole="button">
                  <Text style={[styles.secondaryAction, resendIn > 0 && { opacity: 0.5 }]}>
                    {resendIn > 0 ? t('regResendIn', { s: resendIn }) : t('loginResend')}
                  </Text>
                </Pressable>
                <Text onPress={() => setStep('phone')} style={styles.backAction}>{t('regWrongNumber')}</Text>
              </FormHost>
            ) : step === 'profile' ? (
              <FormHost onSubmit={submitProfile}>
                <Field
                  label={t('regFieldName')}
                  value={profile.name}
                  onChangeText={(v) => setProfile((p) => ({ ...p, name: v }))}
                  placeholder={t('regNamePlaceholder')}
                  textContentType="name"
                  autoComplete="name"
                />
                <Field
                  label={t('regFieldBirthYear')}
                  value={profile.birthYear}
                  onChangeText={(v) => setProfile((p) => ({ ...p, birthYear: v.replace(/\D/g, '') }))}
                  placeholder="e.g. 1995"
                  keyboardType="number-pad"
                  maxLength={4}
                />
                <Text style={styles.channelHint}>{t('regBirthYearHint')}</Text>
                <Text style={styles.intentTitle}>{t('regIntentTitle')}</Text>
                <View style={styles.intentGrid}>
                  {INTENTS.map((intent) => {
                    const selected = profile.intent === intent.id;
                    const label =
                      intent.id === 'invited' ? t('regIntentInvited')
                      : intent.id === 'join' ? t('regIntentJoin')
                      : intent.id === 'create' ? t('regIntentCreate')
                      : t('regIntentPersonal');
                    const sub =
                      intent.id === 'invited' ? t('regIntentInvitedSub')
                      : intent.id === 'join' ? t('regIntentJoinSub')
                      : intent.id === 'create' ? t('regIntentCreateSub')
                      : t('regIntentPersonalSub');
                    return (
                      <Pressable
                        key={intent.id}
                        style={[styles.intentCard, selected && styles.intentCardActive]}
                        onPress={() => setProfile((p) => ({ ...p, intent: intent.id }))}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Ionicons name={intent.icon} size={18} color={selected ? colors.green : colors.muted} />
                        <Text style={[styles.intentLabel, selected && { color: colors.green }]}>{label}</Text>
                        <Text style={styles.intentSub}>{sub}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <PrimaryButton title={t('regContinue')} onPress={submitProfile} loading={busy} />
              </FormHost>
            ) : (
              <View style={{ gap: 12 }}>
                {invitations.map((inv: any) => {
                  const chama = inv.chama_id || {};
                  const name = typeof chama === 'object' ? chama.name : chama;
                  const inviter = inv.invited_by?.name;
                  return (
                    <Card key={inv._id} style={styles.inviteCard}>
                      <Text style={styles.inviteName}>{name || 'A group'}</Text>
                      <Text style={styles.inviteSub}>
                        {inviter ? t('regInvitedBy', { name: inviter }) : t('regInviteSub')}
                      </Text>
                      <View style={styles.inviteActions}>
                        <PrimaryButton
                          title={t('regInviteAccept')}
                          onPress={() => respondToInvite(inv._id, 'accept')}
                          loading={inviteBusy}
                        />
                        <Pressable
                          onPress={() => respondToInvite(inv._id, 'decline')}
                          disabled={inviteBusy}
                          style={styles.inviteDecline}
                          accessibilityRole="button"
                        >
                          <Text style={styles.inviteDeclineText}>{t('regInviteDecline')}</Text>
                        </Pressable>
                      </View>
                    </Card>
                  );
                })}
                <Pressable onPress={() => { toastApi.success(t('regSuccess')); router.replace('/(auth)/onboarding' as any); }} style={styles.skipRow} accessibilityRole="button">
                  <Text style={styles.backAction}>{t('regInviteSkip')}</Text>
                </Pressable>
              </View>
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
  secondaryAction: { color: c.green, fontSize: 15, fontWeight: '800', textAlign: 'center', padding: 10 },
  backAction: { color: c.muted, fontSize: 14, fontWeight: '700', textAlign: 'center', padding: 8 },
  intentTitle: { color: c.ink, fontSize: 14, fontWeight: '800', marginTop: 4 },
  intentGrid: { gap: 8 },
  intentCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12, backgroundColor: c.white,
  },
  intentCardActive: { borderColor: c.green, backgroundColor: c.mint },
  intentLabel: { color: c.ink, fontSize: 13, fontWeight: '800' },
  intentSub: { color: c.muted, fontSize: 11, marginTop: 2, lineHeight: 15 },
  inviteCard: { gap: 6 },
  inviteName: { color: c.ink, fontSize: 15, fontWeight: '900' },
  inviteSub: { color: c.muted, fontSize: 12 },
  inviteActions: { marginTop: 8, gap: 8 },
  inviteDecline: { alignItems: 'center', paddingVertical: 8 },
  inviteDeclineText: { color: c.muted, fontSize: 13, fontWeight: '700' },
  skipRow: { alignItems: 'center', paddingVertical: 8 },
  footnote: { textAlign: 'center', color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 6 },
}));
