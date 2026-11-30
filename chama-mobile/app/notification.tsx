import React, { useEffect } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import api from '../src/api/client';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useAuth } from '../src/auth/AuthContext';
import { useI18n } from '../src/i18n/LanguageContext';
import { useNotifications } from '../src/features/notifications/useNotifications';
import { fullStamp, isNotifUnread, notifCategory, notifIcon, timeAgo } from '../src/features/notifications/meta';
import { ThemeTokens } from '../src/theme/tokens';

// Read-only notification detail — opened from the Inbox list. Viewing marks
// the notice read; there is nothing to edit here.

export default function NotificationScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const workspaceId = workspace?._id || workspace?.id;
  const notifQuery = useNotifications(workspaceId);
  const queryClient = useQueryClient();

  const item = (notifQuery.data || []).find((n: any) => String(n._id || n.id) === String(id));
  const unread = item ? isNotifUnread(item) : false;

  // Safety net — the list card already marks read on tap, but a deep link or
  // a stale list shouldn't leave the notice unread after it's been viewed.
  useEffect(() => {
    if (!item || !unread) return;
    const nid = String(item._id || item.id || '');
    if (!nid) return;
    api.patch(`/notifications/${nid}/read`)
      .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?._id || item?.id]);

  if (notifQuery.isLoading) {
    return (
      <Screen>
        <ScreenHeader title={t('segNotifications')} />
        <Card><Text style={styles.muted}>{t('loading')}</Text></Card>
      </Screen>
    );
  }

  if (!item) {
    return (
      <Screen>
        <ScreenHeader title={t('segNotifications')} />
        <EmptyState
          icon="notifications-off-outline"
          title={t('notifNotFound')}
          description={t('notifNotFoundDesc')}
        />
      </Screen>
    );
  }

  const category = notifCategory(item);
  const icon = notifIcon(item);
  const stamp = item.createdAt || item.created_at;
  const body = item.body || item.message || '';
  const actionUrl = item.action_url || item.actionUrl || item.link || '';
  const actionText = item.action_text || item.actionText || '';

  const openAction = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    if (!actionUrl) return;
    if (actionUrl.startsWith('/')) {
      router.push(actionUrl as any);
    } else if (actionUrl.startsWith('http')) {
      void Linking.openURL(actionUrl).catch(() => {});
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title={t('segNotifications')}
        subtitle={category}
      />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Card style={styles.hero}>
          <View style={[styles.iconWrap, unread && styles.iconWrapUnread]}>
            <Ionicons name={icon} size={30} color={unread ? colors.white : colors.green} />
          </View>
          <Text style={styles.title}>{item.title || item.type || t('notifFallback')}</Text>
          <View style={styles.metaRow}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>{category}</Text>
            </View>
            {unread ? (
              <View style={styles.chipUnread}>
                <View style={styles.dot} />
                <Text style={styles.chipUnreadText}>{t('unread')}</Text>
              </View>
            ) : (
              <View style={styles.chipRead}>
                <Ionicons name="checkmark-done" size={13} color={colors.positive} />
                <Text style={styles.chipReadText}>{t('read')}</Text>
              </View>
            )}
          </View>
          {stamp ? <Text style={styles.stamp}>{fullStamp(stamp)}{timeAgo(stamp) ? ` · ${timeAgo(stamp)}` : ''}</Text> : null}
        </Card>

        {body ? (
          <Card>
            <Text style={styles.body}>{body}</Text>
          </Card>
        ) : null}

        {actionUrl ? (
          <PrimaryButton title={actionText || t('open')} onPress={openAction} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 32 },
  hero: { alignItems: 'center', gap: 12, paddingVertical: 28 },
  iconWrap: {
    width: 64, height: 64, borderRadius: 22,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  iconWrapUnread: { backgroundColor: c.green },
  title: { color: c.ink, fontSize: 20, fontWeight: '900', textAlign: 'center', lineHeight: 26 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: {
    backgroundColor: c.mint, borderRadius: 100,
    paddingVertical: 4, paddingHorizontal: 12,
  },
  chipText: { color: c.green, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  chipUnread: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: `${c.orange}18`, borderRadius: 100,
    paddingVertical: 4, paddingHorizontal: 12,
  },
  chipUnreadText: { color: c.orange, fontSize: 11, fontWeight: '800' },
  chipRead: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: c.mint, borderRadius: 100,
    paddingVertical: 4, paddingHorizontal: 12,
  },
  chipReadText: { color: c.positive, fontSize: 11, fontWeight: '800' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.orange },
  stamp: { color: c.muted, fontSize: 13 },
  body: { color: c.ink, fontSize: 15, lineHeight: 24 },
  muted: { color: c.muted },
}));
