import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton, useAppColors, useThemedStyles } from './ui';
import { ThemeTokens } from '../theme/tokens';

type Props = {
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: any;
};

export default function EmptyState({ icon = 'file-tray-outline', title, description, actionLabel, onAction, style }: Props) {
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.iconWrap}>
        <Ionicons name={icon as any} size={34} color={colors.green} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.desc}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <PrimaryButton title={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 24, gap: 12 },
  iconWrap: {
    width: 68, height: 68, borderRadius: 24, backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  title: { color: c.ink, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  desc: { color: c.muted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  action: { width: '100%', marginTop: 8 },
});
