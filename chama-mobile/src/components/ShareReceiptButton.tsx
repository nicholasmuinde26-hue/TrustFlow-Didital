import React from 'react';
import { Platform, Pressable, Share, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAppColors, useThemedStyles } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';

type Props = {
  title: string;
  lines: string[];
  filename?: string;
};

export default function ShareReceiptButton({ title, lines, filename }: Props) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const handleShare = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    const message = [title, '', ...lines].join('\n');
    try {
      await Share.share(
        Platform.OS === 'ios' ? { message, title } : { message }
      );
    } catch {
      // user dismissed or share unavailable — no-op
    }
    void filename;
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
      onPress={handleShare}
      accessibilityRole="button"
      accessibilityLabel={t('compShareReceiptA11y', { title })}
    >
      <Ionicons name="share-social-outline" size={18} color={colors.green} />
      <Text style={styles.text}>{t('compShareReceipt')}</Text>
    </Pressable>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: c.green,
    borderRadius: 14,
    paddingVertical: 14,
    minHeight: 48,
  },
  pressed: { opacity: 0.7 },
  text: { color: c.green, fontSize: 15, fontWeight: '800' },
});
