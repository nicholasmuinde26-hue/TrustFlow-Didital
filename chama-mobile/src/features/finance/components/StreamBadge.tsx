import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../../components/ui';
import { StreamStatus } from '../types';

export default function StreamBadge({ status }: { status: StreamStatus }) {
  const isOverdue = status === 'overdue';
  const isDue = status === 'due';
  const isPaid = status === 'paid';

  const bg = isOverdue ? `${colors.red}18` : isDue ? `${colors.orange}18` : isPaid ? colors.mint : colors.paper;
  const textColor = isOverdue ? colors.red : isDue ? colors.orange : isPaid ? colors.green : colors.muted;
  const label = status.toUpperCase();

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: 8,
    paddingVertical: 3,
    paddingHorizontal: 8,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
