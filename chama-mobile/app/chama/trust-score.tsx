import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../src/auth/AuthContext';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import SectionHeader from '../../src/components/SectionHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Label, PrimaryButton, Screen, Value, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function TrustScoreScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;

  const trustScoreQuery = useQuery({
    queryKey: ['trust-score', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/workspaces/${workspaceId}/trust-score`));
      return res;
    },
    staleTime: 60_000,
  });

  const trustData = trustScoreQuery.data;
  const score = trustData?.score || 0;
  const getScoreColor = (s: number) => {
    if (s >= 80) return colors.green;
    if (s >= 60) return '#f59e0b';
    if (s >= 40) return '#f97316';
    return colors.red;
  };
  const scoreColor = getScoreColor(score);

  const handleShare = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    // Implement share functionality
  };

  return (
    <Screen>
      <ScreenHeader
        title={t('trustScore')}
        rightAction={{
          icon: 'share-outline',
          onPress: handleShare,
        }}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={trustScoreQuery.isRefetching}
            onRefresh={() => { trustScoreQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {trustScoreQuery.isLoading ? (
          <Card style={styles.heroCard}>
            <LoadingSkeleton width={120} height={60} style={{ marginBottom: 12 }} />
            <LoadingSkeleton width={80} height={16} />
          </Card>
        ) : trustScoreQuery.isError ? (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorText}>{t('trustLoadError')}</Text>
          </Card>
        ) : (
          <>
            {/* Hero Score Card */}
            <Card style={[styles.heroCard, { borderColor: scoreColor }]}>
              <View style={[styles.scoreIcon, { backgroundColor: `${scoreColor}20` }]}>
                <Ionicons name="shield-checkmark" size={40} color={scoreColor} />
              </View>
              <Text style={[styles.scoreNumber, { color: scoreColor }]}>{score}</Text>
              <Text style={styles.scoreLabel}>{t('accountabilityScore')}</Text>
              <Text style={styles.scoreDescription}>
                {score >= 80 ? t('standingExcellent') : score >= 60 ? t('standingGood') : score >= 40 ? t('standingFair') : t('standingNeedsWork')}
              </Text>
            </Card>

            {/* Score Breakdown */}
            <SectionHeader label={t('scoreBreakdown')} />
            <Card style={styles.breakdownCard}>
              <MetricRow
                label={t('metricPayment')}
                value={trustData?.metrics?.payment_consistency || 0}
                max={100}
                color={colors.green}
              />
              <MetricRow
                label={t('metricAttendance')}
                value={trustData?.metrics?.attendance || 0}
                max={100}
                color={colors.green}
              />
              <MetricRow
                label={t('metricTimeliness')}
                value={trustData?.metrics?.timeliness || 0}
                max={100}
                color={colors.green}
              />
              <MetricRow
                label={t('metricPeerRatings')}
                value={trustData?.metrics?.peer_ratings || 0}
                max={100}
                color={colors.green}
              />
            </Card>

            {/* Financial Summary */}
            <SectionHeader label={t('financialSummary')} />
            <Card style={styles.summaryCard}>
              <Label>{t('totalContributed')}</Label>
              <Value>
                {formatKes(trustData?.financials?.total_contributed || 0)}
              </Value>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('outstandingLoans')}</Text>
                  <Text style={styles.summaryValue}>
                    {formatKes(trustData?.financials?.outstanding_loans || 0)}
                  </Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('arrearsLabel')}</Text>
                  <Text style={[styles.summaryValue, trustData?.financials?.arrears > 0 && styles.arrears]}>
                    {formatKes(trustData?.financials?.arrears || 0)}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Peer Ratings */}
            <SectionHeader label={t('peerRatings')} />
            <Card style={styles.ratingsCard}>
              {trustData?.peer_ratings && trustData.peer_ratings.length > 0 ? (
                trustData.peer_ratings.map((rating: any, index: number) => (
                  <View key={rating._id || index} style={styles.ratingItem}>
                    <View style={styles.ratingLeft}>
                      <Text style={styles.raterName}>{rating.rater_name || t('anonymous')}</Text>
                      <View style={styles.stars}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Ionicons
                            key={star}
                            name={star <= (rating.rating || 0) ? 'star' : 'star-outline'}
                            size={16}
                            color="#f59e0b"
                          />
                        ))}
                      </View>
                    </View>
                    <Text style={styles.ratingDate}>
                      {new Date(rating.created_at).toLocaleDateString('en-KE')}
                    </Text>
                  </View>
                ))
              ) : (
                <EmptyState
                  icon="star-outline"
                  title={t('noPeerRatings')}
                  description={t('noPeerRatingsDesc')}
                  style={{ padding: 24 }}
                />
              )}
            </Card>

            {/* Share Button */}
            <PrimaryButton title={t('shareTrustScore')} onPress={handleShare} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function MetricRow({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const percentage = Math.min((value / max) * 100, 100);

  return (
    <View style={styles.metricRow}>
      <Text style={styles.metricLabel}>{label}</Text>
      <View style={styles.metricBarContainer}>
        <View style={[styles.metricBar, { width: `${percentage}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.metricValue}>{value}/{max}</Text>
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 24,
  },
  heroCard: {
    alignItems: 'center',
    paddingVertical: 32,
    borderWidth: 2,
  },
  scoreIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  scoreNumber: {
    fontSize: 64,
    fontWeight: '900',
    letterSpacing: -2,
    marginBottom: 8,
  },
  scoreLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: c.muted,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  scoreDescription: {
    fontSize: 15,
    color: c.ink,
    marginTop: 4,
  },
  breakdownCard: {
    padding: 16,
    gap: 16,
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  metricLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: c.ink,
  },
  metricBarContainer: {
    flex: 2,
    height: 8,
    backgroundColor: c.line,
    borderRadius: 4,
    overflow: 'hidden',
  },
  metricBar: {
    height: '100%',
    borderRadius: 4,
  },
  metricValue: {
    width: 50,
    fontSize: 14,
    fontWeight: '700',
    color: c.ink,
    textAlign: 'right',
  },
  summaryCard: {
    padding: 16,
    gap: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryItem: {
    flex: 1,
  },
  summaryLabel: {
    color: c.muted,
    fontSize: 12,
    marginBottom: 4,
  },
  summaryValue: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  arrears: {
    color: c.red,
  },
  ratingsCard: {
    padding: 16,
  },
  ratingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  ratingLeft: {
    flex: 1,
  },
  raterName: {
    fontSize: 15,
    fontWeight: '700',
    color: c.ink,
    marginBottom: 4,
  },
  stars: {
    flexDirection: 'row',
    gap: 2,
  },
  ratingDate: {
    fontSize: 12,
    color: c.muted,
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
