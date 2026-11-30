import React from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../../src/components/LoadingSkeleton';
import { Card, colors, Screen, themedSheet } from '../../../src/components/ui';
import EmptyState from '../../../src/components/EmptyState';
import { useWorkspace } from '../../../src/workspace/WorkspaceContext';
import { canManageMeetings } from '../../../src/permissions/permissions';
import { useMeeting, useMeetingActions } from '../../../src/features/meetings/hooks';
import { RsvpStatus } from '../../../src/features/meetings/api';
import { useI18n } from '../../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../../src/theme/tokens';

export default function MeetingDetailScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  const canManage = canManageMeetings(role, type);
  const { id } = useLocalSearchParams<{ id: string }>();
  const meetingQuery = useMeeting(id);
  const actions = useMeetingActions();
  const meeting = meetingQuery.data;

  const formatDate = (value?: string) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-KE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const formatTime = (value?: string) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
  };

  const isPast = meeting?.startsAt ? new Date(meeting.startsAt) < new Date() : false;

  const handleRsvp = async (status: RsvpStatus) => {
    if (!meeting?.id) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    actions.rsvp.mutate({ meetingId: meeting.id, status });
  };

  const handleJoin = async () => {
    if (!meeting?.link) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await Linking.openURL(meeting.link);
    } catch {}
  };

  const handleCancel = () => {
    if (!meeting?.id) return;
    appAlert(t('cancelMeetTitle'), t('cancelMeetMsg', { title: meeting.title }), [
      { text: t('keep'), style: 'cancel' },
      {
        text: t('cancelMeetTitle'),
        style: 'destructive',
        onPress: () =>
          actions.cancel.mutate(meeting.id, {
            onSuccess: () => router.back(),
            onError: (e: any) =>
              appAlert(t('couldNotCancel'), e?.response?.data?.message || e?.message || t('tryAgain')),
          }),
      },
    ]);
  };

  const rsvpButton = (status: RsvpStatus, label: string, icon: keyof typeof Ionicons.glyphMap) => {
    const active = meeting?.myRsvp === status;
    return (
      <Pressable
        style={[styles.rsvpBtn, active && styles.rsvpBtnActive]}
        onPress={() => handleRsvp(status)}
        disabled={actions.rsvp.isPending || isPast}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
      >
        <Ionicons name={icon} size={18} color={active ? colors.white : colors.green} />
        <Text style={[styles.rsvpText, active && { color: colors.white }]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('meetingSingular')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={meetingQuery.isRefetching}
            onRefresh={() => {
              void meetingQuery.refetch();
            }}
            tintColor={colors.green}
          />
        }
      >
        {meetingQuery.isLoading ? (
          <Card style={styles.infoCard}>
            <LoadingSkeleton width={180} height={22} style={{ marginBottom: 12 }} />
            <LoadingSkeleton width={140} height={14} />
            <LoadingSkeleton width={120} height={14} style={{ marginTop: 8 }} />
          </Card>
        ) : meetingQuery.isError ? (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorTitle}>{t('couldntLoadMeeting')}</Text>
              <Text style={styles.errorHint}>{t('tapToRetry')}</Text>
            </View>
            <Pressable onPress={() => meetingQuery.refetch()}>
              <Text style={styles.retryText}>{t('retry')}</Text>
            </Pressable>
          </Card>
        ) : !meeting ? (
          <EmptyState
            icon="calendar-outline"
            title={t('meetingNotFound')}
            description={t('meetingGone')}
          />
        ) : (
          <>
            <Card style={styles.infoCard}>
              <Text style={styles.title}>{meeting.title}</Text>
              <View style={styles.infoRow}>
                <Ionicons name="calendar-outline" size={18} color={colors.green} />
                <Text style={styles.infoText}>{formatDate(meeting.startsAt)}</Text>
              </View>
              <View style={styles.infoRow}>
                <Ionicons name="time-outline" size={18} color={colors.green} />
                <Text style={styles.infoText}>{formatTime(meeting.startsAt)}</Text>
              </View>
              {meeting.createdByName ? (
                <View style={styles.infoRow}>
                  <Ionicons name="person-outline" size={18} color={colors.green} />
                  <Text style={styles.infoText}>{t('organisedBy', { name: meeting.createdByName })}</Text>
                </View>
              ) : null}
              {(meeting.going ?? 0) > 0 && (
                <View style={styles.infoRow}>
                  <Ionicons name="people-outline" size={18} color={colors.green} />
                  <Text style={styles.infoText}>
                    {t('goingCount', { count: meeting.going ?? 0 })}{(meeting.notGoing ?? 0) > 0 ? ` · ${t('cantMakeItCount', { count: meeting.notGoing ?? 0 })}` : ''}
                  </Text>
                </View>
              )}
              {meeting.link ? (
                <Pressable style={styles.joinBtn} onPress={handleJoin}>
                  <Ionicons name="videocam-outline" size={18} color={colors.white} />
                  <Text style={styles.joinText}>{t('joinMeeting')}</Text>
                </Pressable>
              ) : null}
            </Card>

            {!isPast && (
              <>
                <Text style={styles.sectionLabel}>{t('willYouAttend')}</Text>
                <View style={styles.rsvpRow}>
                  {rsvpButton('going', t('rsvpGoing'), 'checkmark-circle-outline')}
                  {rsvpButton('not_going', t('rsvpCant'), 'close-circle-outline')}
                </View>
              </>
            )}

            {canManage && !isPast && (
              <Pressable style={styles.cancelBtn} onPress={handleCancel}>
                <Ionicons name="trash-outline" size={16} color={colors.red} />
                <Text style={styles.cancelText}>{t('cancelMeetTitle')}</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, padding: 16, paddingBottom: 32 },
  infoCard: { padding: 16, gap: 12 },
  title: { fontSize: 20, fontWeight: '800', color: c.ink },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { fontSize: 15, color: c.ink },
  joinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: c.green,
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 4,
  },
  joinText: { color: c.white, fontSize: 15, fontWeight: '800' },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  rsvpRow: { flexDirection: 'row', gap: 10 },
  rsvpBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.green,
    backgroundColor: c.white,
    minHeight: 48,
  },
  rsvpBtnActive: { backgroundColor: c.green },
  rsvpText: { fontSize: 14, fontWeight: '800', color: c.green },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.red,
    marginTop: 8,
  },
  cancelText: { color: c.red, fontSize: 14, fontWeight: '700' },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  errorTitle: { color: c.red, fontSize: 14, fontWeight: '700' },
  errorHint: { color: c.muted, fontSize: 13, marginTop: 2 },
  retryText: { color: c.green, fontSize: 14, fontWeight: '800' },
}));
