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
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../src/auth/AuthContext';
import { useMobileNav } from '../../src/navigation/useMobileNav';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import ListItem from '../../src/components/ListItem';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function PollsScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const { isOfficial } = useMobileNav();
  const workspaceId = workspace?._id || workspace?.id;
  const [filter, setFilter] = useState<'open' | 'closed' | 'draft'>('open');

  const pollsQuery = useQuery({
    queryKey: ['polls', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/workspaces/${workspaceId}/polls`));
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.polls)) return res.polls;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 30_000,
  });

  const allPolls = pollsQuery.data || [];
  const openPolls = allPolls.filter((p: any) => p.status === 'open');
  const closedPolls = allPolls.filter((p: any) => p.status === 'closed');
  const draftPolls = allPolls.filter((p: any) => p.status === 'draft');

  const displayedPolls = filter === 'open' ? openPolls : filter === 'closed' ? closedPolls : draftPolls;

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const today = new Date();
    const isToday = date.toDateString() === today.toDateString();
    const isTomorrow = new Date(today.setDate(today.getDate() + 1)).toDateString() === date.toDateString();

    if (isToday) return t('today');
    if (isTomorrow) return t('tomorrow');
    return date.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  const handlePollPress = async (poll: any) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    router.push(`/chama/polls/${poll._id || poll.id}`);
  };

  const handleCreatePoll = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    // Navigate to create poll screen (to be implemented)
    router.push('/chama/polls/create');
  };

  return (
    <Screen>
      <ScreenHeader
        title={t('pollsTitle')}
        rightAction={{
          icon: 'notifications-outline',
          onPress: () => {},
        }}
      />

      {/* Filter Tabs */}
      <View style={styles.filterTabs}>
        <Pressable
          style={[styles.filterTab, filter === 'open' && styles.filterTabActive]}
          onPress={() => setFilter('open')}
        >
          <Text style={[styles.filterTabText, filter === 'open' && styles.filterTabTextActive]}>
            {t('open')} ({openPolls.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterTab, filter === 'closed' && styles.filterTabActive]}
          onPress={() => setFilter('closed')}
        >
          <Text style={[styles.filterTabText, filter === 'closed' && styles.filterTabTextActive]}>
            {t('closedPolls')} ({closedPolls.length})
          </Text>
        </Pressable>
        {isOfficial ? (
          <Pressable
            style={[styles.filterTab, filter === 'draft' && styles.filterTabActive]}
            onPress={() => setFilter('draft')}
          >
            <Text style={[styles.filterTabText, filter === 'draft' && styles.filterTabTextActive]}>
              {t('draftPolls')} ({draftPolls.length})
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pollsQuery.isRefetching}
            onRefresh={() => { pollsQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        <Card style={styles.list}>
          {pollsQuery.isLoading ? (
            <>
              <SkeletonListItem />
              <SkeletonListItem />
              <SkeletonListItem />
            </>
          ) : displayedPolls.length === 0 ? (
            <EmptyState
              icon="podium-outline"
              title={filter === 'open' ? t('noOpenPolls') : filter === 'closed' ? t('noClosedPolls') : t('noDraftPolls')}
              description={filter === 'open' ? t('createPollDesc') : t('closedDesc')}
              style={{ padding: 24 }}
            />
          ) : (
            displayedPolls.map((poll: any) => (
              <ListItem
                key={poll._id || poll.id}
                title={poll.question || t('pollFallback')}
                subtitle={t('endsVotes', { date: formatDate(poll.ends_at), votes: poll.total_votes || 0 })}
                icon="podium-outline"
                iconColor={colors.green}
                onPress={() => handlePollPress(poll)}
              />
            ))
          )}
        </Card>

        {pollsQuery.isError && (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorTitle}>{t('pollsLoadError')}</Text>
              <Text style={styles.errorHint}>{t('tapToRetry')}</Text>
            </View>
          </Card>
        )}
      </ScrollView>

      {/* Create Poll FAB (Officials Only) */}
      {isOfficial && (
        <Pressable
          style={styles.fab}
          onPress={handleCreatePoll}
          accessibilityRole="button"
          accessibilityLabel={t('createPoll')}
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
