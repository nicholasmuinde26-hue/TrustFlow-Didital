import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableWithoutFeedback, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { useAppColors, useThemedStyles, formatKes } from './ui';
import { ThemeTokens } from '../theme/tokens';
import { useI18n } from '../i18n/LanguageContext';
import { useRaiseObligationDispute } from '../features/contributions/hooks';
import { OwedItem } from '../features/contributions/api';

type Props = {
  visible: boolean;
  item: OwedItem | null;
  onClose: () => void;
};

/**
 * "Report a problem" sheet for a single obligation charge. Members explain
 * what is wrong; the charge stays payable meanwhile - resolution is the
 * treasurer's call, not a freeze on payment.
 */
export default function DisputeChargeSheet({ visible, item, onClose }: Props) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const raise = useRaiseObligationDispute();

  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  // Reset the form each time the sheet opens for a charge - adjusted
  // during render rather than in an effect.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const sheetKey = visible && item ? String(item.obligation_id) : null;
  if (sheetKey !== openKey) {
    setOpenKey(sheetKey);
    if (sheetKey) {
      setReason('');
      setDetails('');
      setError('');
      setDone(false);
    }
  }

  const handleClose = () => {
    if (raise.isPending) return;
    onClose();
  };

  const handleSubmit = async () => {
    if (!item) return;
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setError(t('disputeReasonTooShort'));
      return;
    }
    setError('');
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await raise.mutateAsync({ obligationId: item.obligation_id, reason: trimmed, details: details.trim() || undefined });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('disputeRaisedToast'));
      setDone(true);
    } catch (err: any) {
      appAlert(t('onbErrTitle'), err?.response?.data?.message || t('disputeRaiseFailed'));
    }
  };

  if (!visible || !item) return null;

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={handleClose}>
      <TouchableWithoutFeedback onPress={handleClose}>
        <View style={styles.overlay} />
      </TouchableWithoutFeedback>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboardWrap}>
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <View style={styles.handle} />

          {done ? (
            <View style={styles.successCard}>
              <Ionicons name="checkmark-circle" size={36} color={colors.positive} />
              <Text style={styles.successTitle}>{t('disputeRaisedTitle')}</Text>
              <Text style={styles.successSub}>{t('disputeRaisedDesc')}</Text>
              <Pressable style={styles.doneBtn} onPress={handleClose}>
                <Text style={styles.doneBtnText}>{t('done')}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.header}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.headerTitle}>{t('disputeChargeTitle')}</Text>
                  <Text style={styles.headerSub} numberOfLines={1}>
                    {item.name} · {formatKes(item.outstanding)}
                  </Text>
                </View>
                <Pressable onPress={handleClose} hitSlop={12} style={styles.closeBtn}>
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                <Text style={styles.fieldLabel}>{t('disputeReasonLabel').toUpperCase()}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={t('disputeReasonPlaceholder')}
                  placeholderTextColor={colors.muted}
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  maxLength={1000}
                />
                <Text style={styles.fieldLabel}>{t('disputeDetailsLabel').toUpperCase()}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={t('disputeDetailsPlaceholder')}
                  placeholderTextColor={colors.muted}
                  value={details}
                  onChangeText={setDetails}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  maxLength={2000}
                />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <Pressable
                  style={[styles.submitBtn, (!reason.trim() || raise.isPending) && styles.submitBtnDisabled]}
                  onPress={() => { void handleSubmit(); }}
                  disabled={!reason.trim() || raise.isPending}
                >
                  {raise.isPending ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>{t('disputeSubmitBtn')}</Text>
                  )}
                </Pressable>
              </ScrollView>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) =>
  StyleSheet.create({
    overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.48)' },
    keyboardWrap: { flex: 1, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: c.white,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: '85%',
    },
    handle: {
      width: 44, height: 4, borderRadius: 2, backgroundColor: c.line,
      alignSelf: 'center', marginTop: 10, marginBottom: 4,
    },
    header: {
      flexDirection: 'row', alignItems: 'center', gap: 10,
      paddingHorizontal: 18, paddingVertical: 12,
      borderBottomWidth: 1, borderBottomColor: c.line,
    },
    headerTitle: { color: c.ink, fontSize: 16, fontWeight: '900' },
    headerSub: { color: c.muted, fontSize: 12, marginTop: 2 },
    closeBtn: { padding: 6 },
    scroll: { padding: 18, gap: 8 },
    fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, marginTop: 6 },
    input: {
      backgroundColor: c.paper, borderRadius: 12, borderWidth: 1, borderColor: c.line,
      color: c.ink, fontSize: 14, padding: 12, minHeight: 72,
    },
    error: { color: c.red, fontSize: 13, fontWeight: '600' },
    submitBtn: {
      backgroundColor: c.green, borderRadius: 12, paddingVertical: 13,
      alignItems: 'center', marginTop: 8,
    },
    submitBtnDisabled: { opacity: 0.5 },
    submitBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '900' },
    successCard: { alignItems: 'center', padding: 28, gap: 8 },
    successTitle: { color: c.ink, fontSize: 17, fontWeight: '900' },
    successSub: { color: c.muted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
    doneBtn: {
      backgroundColor: c.green, borderRadius: 12, paddingHorizontal: 28, paddingVertical: 11, marginTop: 8,
    },
    doneBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '900' },
  });
