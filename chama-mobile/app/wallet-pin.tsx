import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Redirect, router } from 'expo-router';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../src/components/ScreenHeader';
import PinPad from '../src/components/PinPad';
import { Card, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useWallet } from '../src/features/finance/hooks';
import { financeApi } from '../src/features/finance/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { usePreventScreenCaptureSafe } from '../src/hooks/usePreventScreenCaptureSafe';
import { ThemeTokens } from '../src/theme/tokens';

type Step = 'current' | 'new' | 'confirm';

// Mirrors the backend rules in memberWallet.service.js — the server remains
// the authority; this just fails fast on obviously weak PINs.
function isWeakPin(pin: string): boolean {
  if (!/^\d{4,6}$/.test(pin)) return true;
  const digits = pin.split('').map(Number);
  const allSame = digits.every((d) => d === digits[0]);
  const ascending = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
  const descending = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
  return allSame || ascending || descending;
}

export default function WalletPinScreen() {
  const { t } = useI18n();
  usePreventScreenCaptureSafe('wallet-pin');
  const { activeWorkspace, type } = useWorkspace();
  const walletQuery = useWallet();
  const workspaceId = String(activeWorkspace?._id || activeWorkspace?.id || '');

  const pinSet = Boolean(walletQuery.data?.member_wallet?.pin_set);
  // Lockout is enforced server-side (429); the PIN pad just surfaces the error.

  const [step, setStep] = useState<Step>(pinSet ? 'current' : 'new');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const stepTitle =
    step === 'current'
      ? t('walletPinCurrent')
      : step === 'new'
        ? t('walletPinNew')
        : t('walletPinRepeat');
  const stepSub =
    step === 'confirm' ? t('walletPinSub') : `${t('walletPinScreenSub')}`;

  const submit = async (pin: string) => {
    if (step === 'current') {
      setCurrentPin(pin);
      setStep('new');
      setError('');
      return;
    }
    if (step === 'new') {
      if (isWeakPin(pin)) {
        setError(t('walletPinWeak'));
        return;
      }
      if (pinSet && pin === currentPin) {
        setError(t('compPinWrong'));
        return;
      }
      setNewPin(pin);
      setStep('confirm');
      setError('');
      return;
    }
    // confirm step
    if (pin !== newPin) {
      setError(t('compPinWrong'));
      setStep('new');
      setNewPin('');
      return;
    }
    if (!workspaceId) return;
    setSaving(true);
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (pinSet) {
        await financeApi.changeWalletPin(workspaceId, currentPin, newPin);
      } else {
        await financeApi.setWalletPin(workspaceId, newPin);
      }
      appAlert(t('done'), pinSet ? t('walletPinUpdated') : t('walletPinSetDone'));
      router.back();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || t('tryAgain');
      setError(msg);
      setStep(pinSet ? 'current' : 'new');
      setCurrentPin('');
      setNewPin('');
    } finally {
      setSaving(false);
    }
  };

  // Burial chamas have no member wallet PIN.
  if (type === 'burial-chama') {
    return <Redirect href="/chama/welfare-cover" />;
  }

  return (
    <Screen>
      <ScreenHeader title={t('walletPinScreenTitle')} subtitle={t('walletPinScreenSub')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {walletQuery.isLoading ? (
          <Card style={styles.card}>
            <Text style={styles.body}>{t('loadingContributions')}</Text>
          </Card>
        ) : (
          <>
            <PinPad
              length={6}
              minLength={4}
              title={stepTitle}
              subtitle={stepSub}
              error={error || undefined}
              onComplete={(pin) => { void submit(pin); }}
            />
            {saving ? <Text style={styles.body}>{t('saving')}</Text> : null}
            <PrimaryButton title={t('backLabel')} onPress={() => router.back()} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  card: { padding: 20, alignItems: 'center' },
  body: { color: c.muted, fontSize: 14, textAlign: 'center' },
}));
