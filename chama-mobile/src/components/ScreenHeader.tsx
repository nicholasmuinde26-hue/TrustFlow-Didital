import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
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
  /** Shows a contextual "Ask about this screen" assistant shortcut. */
  assistant?: boolean;
}

export default function ScreenHeader({ title, subtitle, showBack = true, rightAction, assistant }: ScreenHeaderProps) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const pathname = usePathname();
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
            hitSlop={8}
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
        <View style={styles.rightActions}>
          {assistant && (
            <Pressable
              onPress={async () => {
                try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                router.push({ pathname: '/assistant', params: { from: pathname } } as any);
              }}
              style={styles.actionButton}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('askAboutScreen')}
            >
              <Ionicons name="sparkles" size={20} color="#0F7A2A" />
            </Pressable>
          )}
          {rightAction && (
            <Pressable
              onPress={handleRightAction}
              style={styles.actionButton}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('a11yMoreOptions')}
            >
              <Ionicons name={rightAction.icon} size={22} color={colors.ink} />
            </Pressable>
          )}
        </View>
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
    width: 44,
  },
  center: {
    flex: 1,
    alignItems: 'center',
  },
  right: {
    minWidth: 44,
    alignItems: 'flex-end',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButton: {
    width: 44,
    height: 44,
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
