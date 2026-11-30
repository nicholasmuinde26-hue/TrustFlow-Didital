import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAppColors, useThemedStyles } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';

type Props = {
  onComplete: (pin: string) => void;
  error?: string;
  title?: string;
  subtitle?: string;
  // Fixed length (default 4) auto-submits. For variable lengths (e.g. wallet
  // PIN 4–6 digits) pass length=6, minLength=4 — the pad then shows a
  // Confirm button once minLength digits are entered.
  length?: number;
  minLength?: number;
};

const DEFAULT_PIN_LENGTH = 4;

export default function PinPad({ onComplete, error, title, subtitle, length, minLength }: Props) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const maxLength = length ?? DEFAULT_PIN_LENGTH;
  const minLen = minLength ?? maxLength;
  const variable = minLen < maxLength;
  const [pin, setPin] = useState<string>('');

  const handleDigit = async (digit: string) => {
    if (pin.length >= maxLength) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    const next = pin + digit;
    setPin(next);
    if (!variable && next.length === maxLength) {
      onComplete(next);
      // Auto clear after brief delay
      setTimeout(() => setPin(''), 300);
    }
  };

  const handleConfirm = () => {
    if (pin.length < minLen) return;
    onComplete(pin);
    setTimeout(() => setPin(''), 300);
  };

  const handleDelete = async () => {
    if (!pin) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setPin(p => p.slice(0, -1));
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.iconWrap}>
          <Ionicons name="shield-checkmark" size={32} color="#7c3aed" />
        </View>
        <Text style={styles.title}>{title ?? t('pinpadTitle')}</Text>
        <Text style={styles.subtitle}>{subtitle ?? t('pinpadSub')}</Text>
      </View>

      {/* PIN Dots */}
      <View style={styles.dotsRow}>
        {Array.from({ length: maxLength }).map((_, i) => {
          const filled = i < pin.length;
          return (
            <View
              key={i}
              style={[
                styles.dot,
                filled && styles.dotFilled,
                Boolean(error) && styles.dotError,
              ]}
            />
          );
        })}
      </View>

      {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

      {/* Number Grid */}
      <View style={styles.grid}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit => (
          <Pressable
            key={digit}
            style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
            onPress={() => handleDigit(digit)}
            accessibilityRole="button"
            accessibilityLabel={t('a11yDigit', { digit })}
          >
            <Text style={styles.keyText}>{digit}</Text>
          </Pressable>
        ))}

        {/* Bottom row */}
        <View style={styles.keyEmpty} />
        <Pressable
          style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
          onPress={() => handleDigit('0')}
          accessibilityRole="button"
          accessibilityLabel={t('a11yDigit', { digit: '0' })}
        >
          <Text style={styles.keyText}>0</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
          onPress={handleDelete}
          accessibilityRole="button"
          accessibilityLabel={t('a11yDelete')}
        >
          <Ionicons name="backspace-outline" size={24} color={colors.ink} />
        </Pressable>
      </View>

      {variable && (
        <Pressable
          style={({ pressed }) => [
            styles.confirmBtn,
            pin.length < minLen && styles.confirmBtnDisabled,
            pressed && pin.length >= minLen && styles.keyPressed,
          ]}
          onPress={handleConfirm}
          disabled={pin.length < minLen}
          accessibilityRole="button"
        >
          <Text style={[styles.confirmText, pin.length < minLen && styles.confirmTextDisabled]}>
            {t('pinpadConfirm')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 24,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 28,
  },
  iconWrap: {
    width: 64, height: 64, borderRadius: 24,
    backgroundColor: '#f5f0ff',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 8,
  },
  title: {
    color: c.ink,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  subtitle: {
    color: c.muted,
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 20,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: c.line,
    backgroundColor: 'transparent',
  },
  dotFilled: {
    backgroundColor: '#7c3aed',
    borderColor: '#7c3aed',
  },
  dotError: {
    borderColor: c.red,
    backgroundColor: `${c.red}20`,
  },
  errorText: {
    color: c.red,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 280,
    justifyContent: 'space-between',
    gap: 16,
    marginTop: 10,
  },
  key: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    backgroundColor: c.paper,
    transform: [{ scale: 0.96 }],
  },
  keyEmpty: {
    width: 76,
    height: 76,
  },
  keyText: {
    color: c.ink,
    fontSize: 26,
    fontWeight: '800',
  },
  confirmBtn: {
    marginTop: 20,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 100,
    backgroundColor: '#7c3aed',
  },
  confirmBtnDisabled: {
    backgroundColor: c.line,
  },
  confirmText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
  confirmTextDisabled: {
    color: c.muted,
  },
});
