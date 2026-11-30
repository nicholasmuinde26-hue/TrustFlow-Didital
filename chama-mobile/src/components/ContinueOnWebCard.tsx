import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { Card, useAppColors, useThemedStyles } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';

type Props = {
  title: string;
  description: string;
  url?: string;
  badge?: string;
};

export default function ContinueOnWebCard({
  title,
  description,
  url,
  badge,
}: Props) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const badgeText = badge ?? t('compWebOnly');
  const handleOpenWeb = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    if (url) {
      await Linking.openURL(url);
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badgeText}</Text>
        </View>
        <Ionicons name="desktop-outline" size={20} color={colors.muted} />
      </View>

      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>

      {Boolean(url) && (
        <Pressable
          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
          onPress={handleOpenWeb}
          accessibilityRole="button"
          accessibilityLabel={t('compContinueWebA11y', { title })}
        >
          <Text style={styles.actionText}>{t('compContinueWeb')}</Text>
          <Ionicons name="open-outline" size={16} color={colors.green} />
        </Pressable>
      )}
    </Card>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  card: {
    padding: 18,
    gap: 8,
    backgroundColor: c.white,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    borderColor: c.line,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  badge: {
    backgroundColor: c.mint,
    borderRadius: 8,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  badgeText: {
    color: c.green,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: c.ink,
  },
  description: {
    fontSize: 13,
    color: c.muted,
    lineHeight: 18,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  pressed: {
    opacity: 0.7,
  },
  actionText: {
    color: c.green,
    fontSize: 14,
    fontWeight: '800',
  },
});
