import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { colors, formatKes, themedSheet } from '../../../components/ui';
import { MoneyStreamItem } from '../types';
import { ThemeTokens } from '../../../theme/tokens';

type Props = {
  item: MoneyStreamItem;
  onPress: (item: MoneyStreamItem) => void;
};

export default function StreamCard({ item, onPress }: Props) {
  const isDue = item.status === 'due';
  const isOverdue = item.status === 'overdue';
  const isSavingsEmpty = item.kind === 'savings' && item.amountDue === 0;

  const handlePress = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    onPress(item);
  };

  // Quiet compact row for empty savings
  if (isSavingsEmpty) {
    return (
      <Pressable
        style={({ pressed }) => [styles.quietRow, pressed && styles.rowPressed]}
        onPress={handlePress}
      >
        <View style={styles.quietIcon}>
          <Ionicons name="save-outline" size={16} color={colors.muted} />
        </View>
        <Text style={styles.quietText}>Savings · KES 0</Text>
        <Text style={styles.quietAction}>Start saving →</Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatKes(item.amountDue)}`}
    >
      <View style={styles.row}>
        {/* Left: Icon + Title & Subtitle */}
        <View style={[styles.iconWrap, isOverdue && styles.iconWrapOverdue]}>
          <Ionicons
            name={item.icon as any}
            size={20}
            color={isOverdue ? colors.red : colors.green}
          />
        </View>

        <View style={styles.infoCol}>
          <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {item.subtitle || (item.dueDate ? `due ${item.dueDate}` : item.kind)}
          </Text>
        </View>

        {/* Right: Amount & Compact Action Pill */}
        <View style={styles.amountCol}>
          <Text style={[styles.amount, isOverdue && styles.amountOverdue]}>
            {formatKes(item.amountDue)}
          </Text>
          <View style={[styles.actionPill, (isDue || isOverdue) && styles.actionPillDue]}>
            <Text style={[styles.actionPillText, (isDue || isOverdue) && styles.actionPillTextDue]}>
              {item.actionLabel}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={12}
              color={(isDue || isOverdue) ? colors.green : colors.muted}
            />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  card: {
    backgroundColor: c.white,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: c.line,
  },
  cardPressed: {
    backgroundColor: c.paper,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapOverdue: {
    backgroundColor: `${c.red}15`,
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: c.ink,
  },
  subtitle: {
    fontSize: 12,
    color: c.muted,
  },
  amountCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amount: {
    fontSize: 15,
    fontWeight: '900',
    color: c.ink,
  },
  amountOverdue: {
    color: c.red,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 100,
    backgroundColor: c.paper,
  },
  actionPillDue: {
    backgroundColor: c.mint,
  },
  actionPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: c.muted,
  },
  actionPillTextDue: {
    color: c.green,
  },
  quietRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  rowPressed: {
    backgroundColor: c.paper,
  },
  quietIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: c.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietText: {
    fontSize: 13,
    fontWeight: '700',
    color: c.muted,
    flex: 1,
  },
  quietAction: {
    fontSize: 12,
    fontWeight: '800',
    color: c.green,
  },
}));
