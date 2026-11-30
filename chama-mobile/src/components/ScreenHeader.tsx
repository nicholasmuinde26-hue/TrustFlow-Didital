import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAppColors, useThemedStyles } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  rightAction?: {
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  };
}

export default function ScreenHeader({ title, subtitle, showBack = true, rightAction }: ScreenHeaderProps) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const handleBack = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    router.back();
  };

  const handleRightAction = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    rightAction?.onPress();
  };

  return (
    <View style={styles.container}>
      <View style={styles.left}>
        {showBack && (
          <Pressable
            onPress={handleBack}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel={t('a11yGoBack')}
          >
            <Ionicons name="chevron-back" size={24} color={colors.ink} />
          </Pressable>
        )}
      </View>

      <View style={styles.center}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {subtitle && <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>}
      </View>

      <View style={styles.right}>
        {rightAction && (
          <Pressable
            onPress={handleRightAction}
            style={styles.actionButton}
            accessibilityRole="button"
          >
            <Ionicons name={rightAction.icon} size={22} color={colors.ink} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: c.white,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  left: {
    width: 40,
  },
  center: {
    flex: 1,
    alignItems: 'center',
  },
  right: {
    width: 40,
    alignItems: 'flex-end',
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: c.ink,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    color: c.muted,
    marginTop: 2,
  },
});
