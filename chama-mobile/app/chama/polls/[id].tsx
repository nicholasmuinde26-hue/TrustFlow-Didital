import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../src/auth/AuthContext';
import { useMobileNav } from '../../../src/navigation/useMobileNav';
import { pollsApi } from '../../../src/features/polls/api';
import { appAlert, appConfirm, toastApi } from '../../../src/components/DialogHost';
import api, { unwrap } from '../../../src/api/client';
import ScreenHeader from '../../../src/components/ScreenHeader';
import SectionHeader from '../../../src/components/SectionHeader';
import { LoadingSkeleton } from '../../../src/components/LoadingSkeleton';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../../../src/components/ui';
import EmptyState from '../../../src/components/EmptyState';
import { useI18n } from '../../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../../src/theme/tokens';

export default function PollDetailScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const { isOfficial } = useMobileNav();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workspaceId = workspace?._id || workspace?.id;
  const pollId = id;
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);

  const pollQuery = useQuery({
    queryKey: ['poll', workspaceId, pollId],
    enabled: Boolean(workspaceId && pollId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/workspaces/${workspaceId}/polls/${pollId}`));
      return res;
    },
    staleTime: 30_000,
  });

  const poll = pollQuery.data;
  const isClosed = poll?.status === 'closed';
  const isDraft = poll?.status === 'draft';
  const hasVoted = poll?.user_voted;

  const runAdminAction = async (fn: () => Promise<any>, doneKey: string, redirect = false) => {
    if (!workspaceId) return;
    setAdminBusy(true);
    try {
      await fn();
      toastApi.success(t(doneKey));
      if (redirect) {
        router.back();
        return;
      }
      pollQuery.refetch();
    } catch (e: any) {
      appAlert(t('profErrTitle'), e?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setAdminBusy(false);
    }
  };

  const handleVote = async () => {
    if (!selectedOption || !workspaceId) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      // Same payload as the web: optionIds array against
      // POST /workspaces/:id/polls/:pollId/votes
      await api.post(`/workspaces/${workspaceId}/polls/${pollId}/votes`, {
        optionIds: [selectedOption],
      });
      pollQuery.refetch();
    } catch {}
  };

  const getVotePercentage = (votes: number, total: number) => {
    if (total === 0) return 0;
    return Math.round((votes / total) * 100);
  };

  return (
    <Screen>
      <ScreenHeader title={t('pollDetails')} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pollQuery.isRefetching}
            onRefresh={() => { pollQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {pollQuery.isLoading ? (
          <>
            <Card style={styles.infoCard}>
              <LoadingSkeleton width={200} height={20} style={{ marginBottom: 12 }} />
              <LoadingSkeleton width={150} height={14} />
            </Card>
            <Card style={styles.optionsCard}>
              <LoadingSkeleton width={100} height={16} style={{ marginBottom: 8 }} />
              <LoadingSkeleton width={150} height={14} />
            </Card>
          </>
        ) : pollQuery.isError ? (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorText}>{t('pollLoadError')}</Text>
          </Card>
        ) : !poll ? (
          <EmptyState
            icon="git-poll-outline"
            title={t('pollNotFound')}
            description={t('pollGone')}
          />
        ) : (
          <>
            {/* Poll Info Card */}
            <Card style={styles.infoCard}>
              <Text style={styles.title}>{poll.question || t('pollFallback')}</Text>
              {poll.description && (
                <Text style={styles.description}>{poll.description}</Text>
              )}
              <View style={styles.metaRow}>
                <View style={styles.metaItem}>
                  <Ionicons name="people-outline" size={16} color={colors.muted} />
                  <Text style={styles.metaText}>{t('votesOnly', { count: poll.total_votes || 0 })}</Text>
                </View>
                <View style={styles.metaItem}>
                  <Ionicons name="calendar-outline" size={16} color={colors.muted} />
                  <Text style={styles.metaText}>
                    {isClosed ? t('closedPolls') : t('endsAt', { date: new Date(poll.ends_at).toLocaleDateString('en-KE') })}
                  </Text>
                </View>
              </View>
              {hasVoted && (
                <View style={styles.votedBadge}>
                  <Ionicons name="checkmark-circle" size={14} color={colors.white} />
                  <Text style={styles.votedText}>{t('youVoted')}</Text>
                </View>
              )}
            </Card>

            {/* Options */}
            <SectionHeader label={isClosed ? t('results') : t('optionsLabel')} />
            <Card style={styles.optionsCard}>
              {poll.options && poll.options.length > 0 ? (
                poll.options.map((option: any, index: number) => {
                  const votes = option.votes || 0;
                  const total = poll.total_votes || 0;
                  const percentage = getVotePercentage(votes, total);
                  const isSelected = selectedOption === (option.id || option._id || index);

                  return (
                    <View key={option._id || index} style={styles.optionItem}>
                      {isClosed ? (
                        <>
                          <View style={styles.optionHeader}>
                            <Text style={styles.optionText}>{option.text || t('optionFallback', { n: index + 1 })}</Text>
                            <Text style={styles.optionVotes}>{t('votesPct', { votes, pct: percentage })}</Text>
                          </View>
                          <View style={styles.progressBar}>
                            <View style={[styles.progressFill, { width: `${percentage}%` }]} />
                          </View>
                        </>
                      ) : (
                        <Pressable
                          style={[styles.optionPressable, isSelected && styles.optionSelected]}
                          onPress={() => !hasVoted && setSelectedOption(option.id || option._id || String(index))}
                          disabled={hasVoted}
                        >
                          <View style={styles.radioButton}>
                            <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                              {isSelected && <View style={styles.radioInner} />}
                            </View>
                          </View>
                          <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                            {option.text || t('optionFallback', { n: index + 1 })}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })
              ) : (
                <Text style={styles.noOptions}>{t('noOptions')}</Text>
              )}
            </Card>

            {/* Vote Button */}
            {!isClosed && !hasVoted && (
              <PrimaryButton
                title={t('submitVote')}
                onPress={handleVote}
                disabled={!selectedOption}
              />
            )}

            {/* Already Voted Message */}
            {hasVoted && (
              <Card style={styles.votedCard}>
                <Ionicons name="checkmark-circle" size={20} color={colors.green} />
                <Text style={styles.votedMessage}>{t('alreadyVoted')}</Text>
              </Card>
            )}

            {/* Official poll management */}
            {isOfficial && workspaceId && pollId ? (
              <Card style={styles.adminCard}>
                <Text style={styles.adminTitle}>{t('pollManage')}</Text>
                {isDraft ? (
                  <>
                    <PrimaryButton
                      title={t('pollOpenVoting')}
                      onPress={() => runAdminAction(() => pollsApi.publishPoll(workspaceId, pollId), 'pollOpened')}
                      loading={adminBusy}
                    />
                    <Pressable
                      style={styles.adminDanger}
                      disabled={adminBusy}
                      onPress={async () => {
                        const ok = await appConfirm(t('pollDeleteTitle'), t('pollDeleteMsg'));
                        if (ok) runAdminAction(() => pollsApi.cancelPoll(workspaceId, pollId), 'pollDeleted', true);
                      }}
                    >
                      <Text style={styles.adminDangerText}>{t('pollDelete')}</Text>
                    </Pressable>
                  </>
                ) : !isClosed ? (
                  <PrimaryButton
                    title={t('pollCloseVoting')}
                    onPress={() => runAdminAction(() => pollsApi.closePoll(workspaceId, pollId), 'pollClosed')}
                    loading={adminBusy}
                  />
                ) : null}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 24,
  },
  infoCard: {
    padding: 16,
    gap: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: c.ink,
    marginBottom: 4,
  },
  description: {
    fontSize: 15,
    color: c.muted,
    lineHeight: 22,
  },
  metaRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 8,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 13,
    color: c.muted,
  },
  votedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: c.green,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 100,
    marginTop: 8,
  },
  votedText: {
    color: c.white,
    fontSize: 12,
    fontWeight: '700',
  },
  optionsCard: {
    padding: 16,
    gap: 12,
  },
  optionItem: {
    gap: 8,
  },
  optionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optionText: {
    fontSize: 15,
    fontWeight: '600',
    color: c.ink,
  },
  optionVotes: {
    fontSize: 13,
    color: c.muted,
  },
  progressBar: {
    height: 8,
    backgroundColor: c.line,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: c.green,
    borderRadius: 4,
  },
  optionPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  optionSelected: {
    backgroundColor: c.mint,
    borderColor: c.green,
  },
  radioButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  radioOuter: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: c.muted,
  },
  radioOuterSelected: {
    borderColor: c.green,
  },
  radioInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.green,
  },
  optionTextSelected: {
    color: c.green,
  },
  noOptions: {
    fontSize: 14,
    color: c.muted,
    fontStyle: 'italic',
  },
  votedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  votedMessage: {
    flex: 1,
    fontSize: 14,
    color: c.ink,
  },
  adminCard: {
    gap: 10,
    padding: 14,
  },
  adminTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: c.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  adminDanger: {
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.red,
  },
  adminDangerText: {
    color: c.red,
    fontSize: 14,
    fontWeight: '800',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  errorText: {
    color: c.red,
    fontSize: 14,
    fontWeight: '700',
  },
}));
