import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { router } from 'expo-router';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, Screen, themedSheet } from '../src/components/ui';
import { useAuth } from '../src/auth/AuthContext';
import { useMyGroupInvitations, useGroupInvitationActions } from '../src/features/groupInvitations/hooks';
import { GroupInvitation } from '../src/features/groupInvitations/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

function groupOf(invite: GroupInvitation): any {
  return typeof invite.contribution_group_id === 'object' ? invite.contribution_group_id : null;
}

function inviterName(invite: GroupInvitation): string {
  const by = invite.invited_by;
  if (by && typeof by === 'object') return by.name || by.phone || '';
  return '';
}

function formatDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

export default function GroupInvitationsScreen() {
  const { t } = useI18n();
  const { refresh } = useAuth();
  const invitesQuery = useMyGroupInvitations();
  const actions = useGroupInvitationActions();

  const invites = invitesQuery.data || [];

  const respond = (invite: GroupInvitation, accept: boolean) => {
    const mutation = accept ? actions.accept : actions.decline;
    mutation.mutate(String(invite._id), {
      onSuccess: async () => {
        try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
        appAlert(
          accept ? t('inviteAccepted') : t('inviteDeclined'),
          accept ? t('inviteAcceptedBody') : ''
        );
        if (accept) await refresh();
      },
      onError: (e: any) =>
        appAlert(t('errInviteResponse'), e?.response?.data?.message || e?.message || t('tryAgain')),
    });
  };

  return (
    <Screen>
      <ScreenHeader title={t('groupInvitesTitle')} subtitle={t('groupInvitesSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={invitesQuery.isRefetching}
            onRefresh={async () => { await invitesQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {invitesQuery.isLoading ? (
          <>
            <Card><LoadingSkeleton width="100%" height={110} /></Card>
            <Card><LoadingSkeleton width="100%" height={110} /></Card>
          </>
        ) : invites.length === 0 ? (
          <EmptyState
            icon="mail-open-outline"
            title={t('noInvitesTitle')}
            description={t('noInvitesDesc')}
          />
        ) : (
          invites.map((invite) => {
            const group = groupOf(invite);
            const busy = actions.accept.isPending || actions.decline.isPending;
            return (
              <Card key={invite._id} style={styles.inviteCard}>
                <View style={styles.inviteHeader}>
                  <View style={styles.inviteIcon}>
                    <Ionicons name="people-circle-outline" size={22} color={colors.green} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.inviteName} numberOfLines={1}>
                      {group?.name || t('aGroup')}
                    </Text>
                    <Text style={styles.inviteMeta} numberOfLines={1}>
                      {[
                        inviterName(invite) ? t('inviteFrom', { name: inviterName(invite) }) : null,
                        group?.type ? String(group.type) : null,
                        invite.expires_at ? t('expiresOn', { date: formatDate(invite.expires_at) }) : null,
                      ].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                </View>
                {invite.message ? (
                  <Text style={styles.inviteMessage} numberOfLines={3}>{invite.message}</Text>
                ) : null}
                <View style={styles.inviteActions}>
                  <Pressable
                    style={({ pressed }) => [styles.declineBtn, pressed && styles.rowPressed]}
                    onPress={() => respond(invite, false)}
                    disabled={busy}
                    accessibilityRole="button"
                  >
                    <Text style={styles.declineText}>{t('declineInvite')}</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.acceptBtn, pressed && styles.rowPressed]}
                    onPress={() => respond(invite, true)}
                    disabled={busy}
                    accessibilityRole="button"
                  >
                    <Ionicons name="checkmark" size={16} color={colors.white} />
                    <Text style={styles.acceptText}>{t('acceptInvite')}</Text>
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}

        <Pressable
          style={({ pressed }) => [styles.joinLink, pressed && styles.rowPressed]}
          onPress={() => router.push('/join' as any)}
          accessibilityRole="button"
        >
          <Ionicons name="key-outline" size={16} color={colors.green} />
          <Text style={styles.joinLinkText}>{t('haveJoinCode')}</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 36 },
  inviteCard: { gap: 12 },
  inviteHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  inviteIcon: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center',
  },
  inviteName: { color: c.ink, fontSize: 16, fontWeight: '900' },
  inviteMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  inviteMessage: {
    color: c.ink, fontSize: 13,
    backgroundColor: c.paper, borderRadius: 12, padding: 12,
  },
  inviteActions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  declineBtn: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingVertical: 10, paddingHorizontal: 18, backgroundColor: c.white,
  },
  declineText: { color: c.muted, fontSize: 14, fontWeight: '800' },
  acceptBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: c.green, borderRadius: 12,
    paddingVertical: 10, paddingHorizontal: 18,
  },
  acceptText: { color: c.white, fontSize: 14, fontWeight: '800' },
  rowPressed: { opacity: 0.85 },
  joinLink: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14,
  },
  joinLinkText: { color: c.green, fontSize: 14, fontWeight: '800' },
}));
