import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../settings/haptics';
import { appAlert } from './DialogHost';
import { useI18n } from '../i18n/LanguageContext';
import { useOfflineQueue } from '../offline/useOfflineQueue';
import { clearSentActions } from '../offline/actionQueue';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  sent: 'Sent',
  failed: 'Failed',
};

/** Amber strip shown while offline-queued actions are waiting to sync.
 *  Tap for the per-action Pending/Sent list. */
export default function QueuedActionsBanner() {
  const { t } = useI18n();
  const items = useOfflineQueue();
  const pending = items.filter((i) => i.status === 'pending');
  const recent = items.filter((i) => i.status !== 'pending').slice(0, 5);
  if (pending.length === 0 && recent.length === 0) return null;

  const showDetails = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    const lines = items.slice(0, 8).map((i) => `• ${i.label} — ${STATUS_LABEL[i.status] || i.status}`);
    appAlert(t('queuedActionsTitle'), lines.join('\n'), [
      { text: t('clearSent'), onPress: () => { void clearSentActions(); } },
      { text: t('done'), style: 'cancel' },
    ]);
  };

  return (
    <Pressable onPress={showDetails} style={styles.banner} accessibilityRole="button" accessibilityLabel={t('queuedActionsTitle')}>
      <Ionicons name="cloud-upload-outline" size={14} color="#9A4A0B" />
      <Text style={styles.text} numberOfLines={1}>
        {pending.length > 0
          ? t('queuedActionsPending', { count: pending.length })
          : t('queuedActionsSynced')}
      </Text>
      <Ionicons name="chevron-forward" size={13} color="#9A4A0B" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    backgroundColor: '#FDEBD3', borderRadius: 12,
    paddingVertical: 8, paddingHorizontal: 12, marginHorizontal: 16, marginTop: 8,
  },
  text: { flex: 1, color: '#9A4A0B', fontSize: 12, fontWeight: '700' },
});
