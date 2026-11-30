import React from 'react';
import { View } from 'react-native';
import { useThemedStyles } from './ui';
import { ThemeTokens } from '../theme/tokens';

interface LoadingSkeletonProps {
  width?: string | number;
  height?: number;
  style?: any;
}

export default function LoadingSkeleton({ width = '100%', height = 20, style }: LoadingSkeletonProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={[
        styles.skeleton,
        { width, height },
        style,
      ]}
    />
  );
}

export { LoadingSkeleton };

export function SkeletonCard() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <LoadingSkeleton width={120} height={16} />
      </View>
      <View style={styles.cardBody}>
        <LoadingSkeleton width="100%" height={20} style={{ marginBottom: 12 }} />
        <LoadingSkeleton width="75%" height={16} />
      </View>
    </View>
  );
}

export function SkeletonListItem() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.listItem}>
      <View style={styles.icon} />
      <View style={styles.content}>
        <LoadingSkeleton width={150} height={16} style={{ marginBottom: 8 }} />
        <LoadingSkeleton width={100} height={14} />
      </View>
    </View>
  );
}

const makeStyles = (c: ThemeTokens) => ({
  skeleton: {
    backgroundColor: c.line,
    borderRadius: 4,
  },
  card: {
    backgroundColor: c.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: c.line,
  },
  cardHeader: {
    marginBottom: 12,
  },
  cardBody: {
    gap: 8,
  },
  listItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: c.white,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    gap: 14,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.line,
  },
  content: {
    flex: 1,
  },
});
