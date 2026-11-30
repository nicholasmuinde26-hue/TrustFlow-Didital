import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import api, { unwrap } from '../api/client';
import PinPad from './PinPad';
import { useThemedStyles } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import {
  subscribeStepUpRequest,
  resolveStepUp,
  rejectStepUp,
} from '../leadership/leadershipBridge';
import { ThemeTokens } from '../theme/tokens';

type PendingRequest = { action?: string; chamaId?: string; message?: string } | null;

// Global step-up PIN prompt. The axios interceptor calls
// requestStepUpToken() when a sensitive endpoint answers
// LEADERSHIP_STEP_UP_REQUIRED; this modal collects the PIN, mints the
// step-up token, and resolves the waiting request.
export default function StepUpPinModal() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const [request, setRequest] = useState<PendingRequest>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeStepUpRequest(setRequest), []);

  const cancel = () => {
    setRequest(null);
    setError('');
    rejectStepUp();
  };

  const submit = async (pin: string) => {
    if (!request?.chamaId || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = unwrap<any>(await api.post(`/chamas/${request.chamaId}/leadership/step-up`, {
        pin,
        action: request.action,
      }));
      const token = res?.token || res?.sessionToken || res?.accessToken;
      if (!token) throw new Error('No token returned');
      resolveStepUp(token);
      setRequest(null);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(msg || t('compPinWrong'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={Boolean(request)} transparent animationType="fade" onRequestClose={cancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{t('compStepUpTitle')}</Text>
          <Text style={styles.subtitle}>
            {request?.message || t('compStepUpSub')}
          </Text>
          <PinPad
            onComplete={submit}
            error={error}
            title=""
            subtitle=""
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable onPress={cancel} style={styles.cancelBtn} accessibilityRole="button">
            <Text style={styles.cancelText}>{t('compCancel')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: c.white,
    borderRadius: 24,
    padding: 20,
    width: '100%',
    maxWidth: 380,
    gap: 12,
  },
  title: { color: c.ink, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  subtitle: { color: c.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  error: { color: c.red, fontSize: 13, textAlign: 'center', fontWeight: '700' },
  cancelBtn: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { color: c.muted, fontSize: 15, fontWeight: '700' },
});
