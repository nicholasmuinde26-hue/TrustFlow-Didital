import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { canManageMeetings } from '../../src/permissions/permissions';
import { useMeetings } from '../../src/features/meetings/hooks';
import ScreenHeader from '../../src/components/ScreenHeader';
import ListItem from '../../src/components/ListItem';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function MeetingsScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  const canManage = canManageMeetings(role, type);
  const [filter, setFilter] = useState<'upcoming' | 'past'>('upcoming');

  const meetingsQuery = useMeetings();

  const allMeetings = meetingsQuery.data || [];
  const now = new Date();

  const upcomingMeetings = allMeetings.filter((m) => new Date(m.startsAt) > now);
  const pastMeetings = allMeetings.filter((m) => new Date(m.startsAt) <= now);

  const displayedMeetings = filter === 'upcoming' ? upcomingMeetings : pastMeetings;

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const today = new Date();
    const isToday = date.toDateString() === today.toDateString();
    const isTomorrow = new Date(today.setDate(today.getDate() + 1)).toDateString() === date.toDateString();

    if (isToday) return t('today');
    if (isTomorrow) return t('tomorrow');
    return date.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString('en-KE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleMeetingPress = async (meeting: any) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    router.push(`/chama/meetings/${meeting.id || meeting._id}`);
  };

  const handleCreateMeeting = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    router.push('/chama/meetings/create');
  };

  return (
    <Screen>
      <ScreenHeader
        title={t('meetings')}
        rightAction={{
          icon: 'calendar-outline',
          onPress: () => {},
        }}
      />

      {/* Filter Tabs */}
      <View style={styles.filterTabs}>
        <Pressable
          style={[styles.filterTab, filter === 'upcoming' && styles.filterTabActive]}
          onPress={() => setFilter('upcoming')}
        >
          <Text style={[styles.filterTabText, filter === 'upcoming' && styles.filterTabTextActive]}>
            {t('upcoming')} ({upcomingMeetings.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterTab, filter === 'past' && styles.filterTabActive]}
          onPress={() => setFilter('past')}
        >
          <Text style={[styles.filterTabText, filter === 'past' && styles.filterTabTextActive]}>
            {t('pastMeetings')} ({pastMeetings.length})
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={meetingsQuery.isRefetching}
            onRefresh={() => { meetingsQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        <Card style={styles.list}>
          {meetingsQuery.isLoading ? (
            <>
              <SkeletonListItem />
              <SkeletonListItem />
              <SkeletonListItem />
            </>
          ) : displayedMeetings.length === 0 ? (
            <EmptyState
              icon="calendar-outline"
              title={filter === 'upcoming' ? t('subNoMeetings') : t('noPastMeetings')}
              description={filter === 'upcoming' ? t('scheduleStart') : t('historyAppears')}
              style={{ padding: 24 }}
            />
          ) : (
            displayedMeetings.map((meeting: any) => (
              <ListItem
                key={meeting.id || meeting._id}
                title={meeting.title || t('meetingFallback')}
                subtitle={`${formatDate(meeting.startsAt)} · ${formatTime(meeting.startsAt)}${(meeting.going ?? 0) > 0 ? ` · ${t('goingCount', { count: meeting.going })}` : ''}`}
                icon="calendar-outline"
                iconColor={colors.green}
                onPress={() => handleMeetingPress(meeting)}
              />
            ))
          )}
        </Card>

        {meetingsQuery.isError && (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorTitle}>{t('meetLoadError')}</Text>
              <Text style={styles.errorHint}>{t('tapToRetry')}</Text>
            </View>
          </Card>
        )}
      </ScrollView>

      {/* Create Meeting FAB (managers only, mirrors backend canManage) */}
      {canManage && (
        <Pressable
          style={styles.fab}
          onPress={handleCreateMeeting}
          accessibilityRole="button"
          accessibilityLabel={t('createMeeting')}
        >
          <Ionicons name="add" size={24} color={colors.white} />
        </Pressable>
      )}
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 24,
  },
  filterTabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 100,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: '#E8F0EA',
    alignItems: 'center',
  },
  filterTabActive: {
    backgroundColor: c.green,
    borderColor: c.green,
  },
  filterTabText: {
    color: '#4F6455',
    fontSize: 14,
    fontWeight: '700',
  },
  filterTabTextActive: {
    color: c.white,
  },
  list: {
    overflow: 'hidden',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  errorTitle: {
    color: c.red,
    fontSize: 14,
    fontWeight: '700',
  },
  errorHint: {
    color: '#4F6455',
    fontSize: 13,
    marginTop: 2,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.green,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: c.green,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
}));
