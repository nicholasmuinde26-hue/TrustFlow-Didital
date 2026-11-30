import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, ViewProps } from 'react-native';
import { useAppColors, useThemedStyles } from './ui';
import { ThemeTokens } from '../theme/tokens';

type Props = ViewProps & { width?: number | string; height?: number; radius?: number };

export default function Skeleton({ width = '100%', height = 20, radius = 10, style, ...props }: Props) {
  const colors = useAppColors();
  const [opacity] = useState(() => new Animated.Value(0.4));

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[{ width: width as any, height, borderRadius: radius, backgroundColor: colors.line, opacity }, style]}
      {...props}
    />
  );
}

export function SkeletonCard() {
  const styles = useThemedStyles(makeCardStyles);
  return (
    <View style={styles.card}>
      <Skeleton height={14} width="40%" />
      <Skeleton height={28} width="65%" />
      <Skeleton height={14} width="55%" />
    </View>
  );
}

const makeCardStyles = (c: ThemeTokens) => StyleSheet.create({
  card: {
    backgroundColor: c.white, borderRadius: 22, padding: 18,
    borderWidth: 1, borderColor: c.line, gap: 12,
  },
});
