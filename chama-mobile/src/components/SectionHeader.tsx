import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from './ui';
import { ThemeTokens } from '../theme/tokens';

interface SectionHeaderProps {
  label: string;
  actionLabel?: string;
  onActionPress?: () => void;
}

export default function SectionHeader({ label, actionLabel, onActionPress }: SectionHeaderProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      {actionLabel && onActionPress && (
        <Pressable onPress={onActionPress} accessibilityRole="button">
          <Text style={styles.action}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: c.muted,
    textTransform: 'uppercase',
  },
  action: {
    fontSize: 13,
    fontWeight: '800',
    color: c.green,
  },
});
