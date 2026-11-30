import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/LanguageContext';
import type { I18nKey } from '../constants/i18n';
import { isOfficial } from '../navigation/useMobileNav';

type PendingCounts = {
  loans?: number;
  join_requests?: number;
  withdrawals?: number;
  exits?: number;
  fines?: number;
};

type Props = { onPress: () => void };

const COUNT_KEYS: Record<string, [I18nKey, I18nKey]> = {
  loan: ['cntLoanOne', 'cntLoanMany'],
  'join request': ['cntJoinOne', 'cntJoinMany'],
  withdrawal: ['cntWithdrawOne', 'cntWithdrawMany'],
  'exit request': ['cntExitOne', 'cntExitMany'],
};

export default function NeedsYouCard({ onPress }: Props) {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;

  const { data, isLoading } = useQuery<PendingCounts>({
    queryKey: ['leadership-counts', workspaceId],
    enabled: Boolean(workspaceId) && isOfficial(workspace?.role, workspace?.type),
    queryFn: async () =>
      unwrap<PendingCounts>(
        await api.get(`/workspaces/${workspaceId}/leadership/pending-counts`)
      ),
    staleTime: 60_000,
  });

  if (!isOfficial(workspace?.role, workspace?.type)) return null;

  const counts = (
    [
      ['loan', data?.loans ?? 0],
      ['join request', data?.join_requests ?? 0],
      ['withdrawal', data?.withdrawals ?? 0],
      ['exit request', data?.exits ?? 0],
    ] as [string, number][]
  ).filter(([, n]) => n > 0);

  const total = counts.reduce((sum, [, n]) => sum + n, 0);
  if (!isLoading && total === 0) return null;

  const summary = counts
    .map(([label, n]) => {
      const [one, many] = COUNT_KEYS[label] ?? ['cntLoanOne', 'cntLoanMany'];
      return t(n === 1 ? one : many, { n });
    })
    .join(' · ');

  const handlePress = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('compNeedsA11y', { count: total })}
    >
      <View style={styles.iconWrap}>
        <Ionicons name="shield-checkmark" size={22} color="#fff" />
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{t('compNeedsAttention')}</Text>
        <Text style={styles.summary} numberOfLines={1}>
          {isLoading ? t('compCheckingQueue') : summary}
        </Text>
      </View>
      {total > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{total}</Text>
        </View>
      )}
      <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#7c3aed', borderRadius: 20, padding: 16,
    minHeight: 68,
  },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  iconWrap: {
    width: 40, height: 40, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  body: { flex: 1 },
  title: { color: '#fff', fontSize: 15, fontWeight: '800' },
  summary: { color: 'rgba(255,255,255,0.75)', fontSize: 13, marginTop: 2 },
  badge: {
    backgroundColor: '#fff', borderRadius: 20,
    minWidth: 26, height: 26, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 7,
  },
  badgeText: { color: '#7c3aed', fontSize: 13, fontWeight: '900' },
});
