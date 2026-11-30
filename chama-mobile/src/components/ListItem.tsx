import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppColors, useThemedStyles } from './ui';
import { ThemeTokens } from '../theme/tokens';

interface ListItemProps {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  rightElement?: React.ReactNode;
  showChevron?: boolean;
  onPress?: () => void;
  disabled?: boolean;
}

export default function ListItem({
  title,
  subtitle,
  icon,
  iconColor,
  rightElement,
  showChevron = true,
  onPress,
  disabled = false,
}: ListItemProps) {
  const colors = useAppColors();
  const effectiveIconColor = iconColor || colors.green;
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.container,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
      accessibilityRole="button"
    >
      {icon && (
        <View style={[styles.iconContainer, { backgroundColor: `${effectiveIconColor}20` }]}>
          <Ionicons name={icon} size={20} color={effectiveIconColor} />
        </View>
      )}

      <View style={styles.content}>
        <Text style={[styles.title, disabled && styles.titleDisabled]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (
          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </View>

      <View style={styles.right}>
        {rightElement}
        {showChevron && !rightElement && (
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        )}
      </View>
    </Pressable>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: c.white,
    minHeight: 64,
    gap: 14,
  },
  pressed: {
    backgroundColor: c.paper,
  },
  disabled: {
    opacity: 0.5,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: c.ink,
    letterSpacing: -0.2,
  },
  titleDisabled: {
    color: c.muted,
  },
  subtitle: {
    fontSize: 13,
    color: c.muted,
    marginTop: 3,
    lineHeight: 18,
  },
  right: {
    alignItems: 'center',
  },
});
