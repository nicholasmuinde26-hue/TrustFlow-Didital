import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAppColors, useThemedStyles } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';

type Props = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function DestructiveConfirm({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: Props) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  if (!visible) return null;

  const handleConfirm = async () => {
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } catch {}
    onConfirm();
  };

  const handleCancel = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    onCancel();
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onCancel}>
      <TouchableWithoutFeedback onPress={onCancel}>
        <View style={styles.overlay} />
      </TouchableWithoutFeedback>

      <View style={styles.centerContainer}>
        <View style={styles.modalCard}>
          <View style={styles.iconWrap}>
            <Ionicons name="warning-outline" size={32} color={colors.red} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.actions}>
            <Pressable
              style={[styles.btn, styles.cancelBtn]}
              onPress={handleCancel}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>{cancelLabel ?? t('compCancel')}</Text>
            </Pressable>

            <Pressable
              style={[styles.btn, styles.confirmBtn]}
              onPress={handleConfirm}
              accessibilityRole="button"
            >
              <Text style={styles.confirmText}>{confirmLabel ?? t('actionDelete')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: c.white,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: `${c.red}15`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: c.ink,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    color: c.muted,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  btn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    backgroundColor: c.paper,
    borderWidth: 1,
    borderColor: c.line,
  },
  cancelText: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  confirmBtn: {
    backgroundColor: c.red,
  },
  confirmText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
});
