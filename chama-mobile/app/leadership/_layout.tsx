import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import PinPad from '@/src/components/PinPad';
import { Screen, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';
import { LeadershipSessionProvider, useLeadershipSession } from '@/src/features/leadership/session';
import { hasBiometrics, authenticateWithBiometrics } from '@/src/leadership/biometrics';

// Leadership Desk shell: ONE biometric + PIN gate in front of every
// leadership route. While locked, only the gate renders — the Stack
// (and therefore every sub-screen's queries) stays unmounted, so no
// desk data is even fetched before verification.
function LeadershipGate() {
  const { t } = useI18n();
  const session = useLeadershipSession();

  const [pinError, setPinError] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioPassed, setBioPassed] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);

  // First-visit PIN creation — mirrors the web gate's "create" state: a
  // leader whose seat has no PIN yet chooses one and confirms it before
  // the desk opens. Backend accepts 4–6 digits.
  const [createStep, setCreateStep] = useState<'enter' | 'confirm'>('enter');
  const [newPin, setNewPin] = useState('');
  const [setupBusy, setSetupBusy] = useState(false);
  const creating = !session.hasPinConfigured;

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const available = await hasBiometrics();
      if (cancelled) return;
      setBioAvailable(available);
      if (!available) { setBioPassed(true); return; }
      setBioBusy(true);
      const ok = await authenticateWithBiometrics(t('bioPrompt'));
      if (!cancelled) { setBioPassed(ok); setBioBusy(false); }
    })();
    return () => { cancelled = true; };
  }, [t]);

  // Re-arm the biometric gate whenever the desk locks.
  const [wasAuthed, setWasAuthed] = useState(session.isAuthenticated);
  if (session.isAuthenticated !== wasAuthed) {
    setWasAuthed(session.isAuthenticated);
    if (!session.isAuthenticated) {
      setBioPassed(false);
      setPinError('');
    }
  }

  const retryBiometric = async () => {
    setBioBusy(true);
    const ok = await authenticateWithBiometrics(t('bioPrompt'));
    setBioPassed(ok);
    setBioBusy(false);
  };

  const handlePinSubmit = async (pin: string) => {
    const success = await session.verifyPin(pin);
    if (success) {
      setPinError('');
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
    } else {
      setPinError(t('pinIncorrect'));
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
    }
  };

  const handleCreateEnter = (pin: string) => {
    if (pin.length < 4) { setPinError(t('pinTooShort')); return; }
    setNewPin(pin);
    setPinError('');
    setCreateStep('confirm');
  };

  const handleCreateConfirm = async (pin: string) => {
    if (setupBusy) return;
    if (pin !== newPin) {
      setPinError(t('pinMismatch'));
      setNewPin('');
      setCreateStep('enter');
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
      return;
    }
    setSetupBusy(true);
    setPinError('');
    try {
      await session.setupPin(pin);
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
    } catch (error: any) {
      setPinError(error?.response?.data?.message || t('pinSetupFailed'));
      setNewPin('');
      setCreateStep('enter');
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
    } finally {
      setSetupBusy(false);
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="shield-checkmark" size={22} color="#7c3aed" />
          <View>
            <Text style={styles.headerTitle}>{t('leadershipDesk')}</Text>
            <Text style={styles.headerSub}>{t('pinSessionSub')}</Text>
          </View>
        </View>
      </View>

      {session.loading ? (
        <View style={styles.pinWrap}>
          <ActivityIndicator size="large" color="#7c3aed" />
        </View>
      ) : creating ? (
        <ScrollView contentContainerStyle={styles.pinWrap} keyboardShouldPersistTaps="handled">
          <View style={styles.createCard}>
            <Ionicons name="keypad-outline" size={40} color="#7c3aed" />
            <Text style={styles.createTitle}>
              {createStep === 'enter' ? t('createPinTitle') : t('confirmPinTitle')}
            </Text>
            <Text style={styles.createSub}>
              {createStep === 'enter' ? t('createPinSub') : t('confirmPinSub')}
            </Text>
          </View>
          <PinPad
            key={createStep}
            length={6}
            minLength={4}
            onComplete={createStep === 'enter' ? handleCreateEnter : handleCreateConfirm}
            error={pinError}
          />
          {setupBusy && <ActivityIndicator style={{ marginTop: 12 }} color="#7c3aed" />}
        </ScrollView>
      ) : bioAvailable && !bioPassed ? (
        <ScrollView contentContainerStyle={styles.pinWrap}>
          <View style={styles.bioCard}>
            <Ionicons name="finger-print-outline" size={44} color="#7c3aed" />
            <Text style={styles.bioTitle}>{t('verifyItsYou')}</Text>
            <Text style={styles.bioSub}>{t('bioSub')}</Text>
            <Pressable
              style={({ pressed }) => [styles.bioBtn, (pressed || bioBusy) && { opacity: 0.8 }]}
              onPress={retryBiometric}
              disabled={bioBusy}
              accessibilityRole="button"
            >
              <Text style={styles.bioBtnText}>{bioBusy ? t('waiting') : t('unlockBio')}</Text>
            </Pressable>
            <Pressable onPress={() => setBioPassed(true)} hitSlop={8}>
              <Text style={styles.bioFallback}>{t('usePinInstead')}</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.pinWrap} keyboardShouldPersistTaps="handled">
          <PinPad
            onComplete={handlePinSubmit}
            error={pinError}
            title={t('enterPinTitle')}
            subtitle={t('enterPinSub')}
          />
        </ScrollView>
      )}
    </Screen>
  );
}

function LeadershipNavigator() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />
  );
}

export default function LeadershipLayout() {
  return (
    <LeadershipSessionProvider>
      <LeadershipGateOrStack />
    </LeadershipSessionProvider>
  );
}

function LeadershipGateOrStack() {
  const session = useLeadershipSession();
  return session.isAuthenticated ? <LeadershipNavigator /> : <LeadershipGate />;
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: '900', color: c.ink },
  headerSub: { fontSize: 12, color: c.muted, marginTop: 1 },
  pinWrap: { flexGrow: 1, justifyContent: 'center', paddingBottom: 40 },
  createCard: {
    alignItems: 'center', paddingVertical: 20, paddingHorizontal: 16, gap: 8, marginBottom: 8,
  },
  createTitle: { color: c.ink, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  createSub: { color: c.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  bioCard: {
    alignItems: 'center', paddingVertical: 32, paddingHorizontal: 20, gap: 10,
    backgroundColor: c.white, borderRadius: 20, borderWidth: 1, borderColor: c.line,
  },
  bioTitle: { color: c.ink, fontSize: 20, fontWeight: '900' },
  bioSub: { color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  bioBtn: {
    marginTop: 8, backgroundColor: '#7c3aed', borderRadius: 14,
    paddingVertical: 14, paddingHorizontal: 28,
  },
  bioBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  bioFallback: { color: c.muted, fontSize: 13, fontWeight: '700', marginTop: 4 },
}));
