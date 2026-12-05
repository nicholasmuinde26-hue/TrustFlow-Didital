import React, { useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useRateableOfficials, useOfficialRatingActions } from '../../src/features/officials/hooks';
import { RateableOfficial } from '../../src/features/officials/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= Math.round(value) ? 'star' : 'star-outline'}
          size={size}
          color={colors.orange}
        />
      ))}
    </View>
  );
}

const ROLE_LABELS: Record<string, I18nKey> = {
  chairperson: 'roleChairperson',
  treasurer: 'roleTreasurer',
  secretary: 'roleSecretary',
  auditor: 'roleAuditor',
  committee_member: 'roleCommittee',
};

export default function OfficialsScreen() {
  const { t } = useI18n();
  const query = useRateableOfficials();
  const actions = useOfficialRatingActions();
  const [ratingTarget, setRatingTarget] = useState<RateableOfficial | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');

  const officials = query.data || [];

  const openRating = (official: RateableOfficial) => {
    setRatingTarget(official);
    setStars(official.viewerRating || 0);
    setComment('');
  };

  const submit = () => {
    if (!ratingTarget || stars < 1) {
      appAlert(t('pickRating'), t('pickRatingDesc'));
      return;
    }
    actions.submit.mutate(
      { membershipId: ratingTarget.membershipId, payload: { rating: stars, comment: comment.trim() || null } },
      {
        onSuccess: () => setRatingTarget(null),
        onError: (e: any) =>
          appAlert(t('errSubmit'), e?.response?.data?.message || e?.message || t('tryAgain')),
      }
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('officials')} subtitle={t('officialsSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} tintColor={colors.green} />
        }
      >
        {query.isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : query.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('officialsLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={() => { void query.refetch(); }}
          />
        ) : officials.length === 0 ? (
          <EmptyState
            icon="ribbon-outline"
            title={t('noOfficials')}
            description={t('noOfficialsDesc')}
          />
        ) : (
          officials.map((o) => (
            <Card key={o.membershipId} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.avatar}>
                  <Ionicons name="ribbon-outline" size={18} color={colors.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{o.name}</Text>
                  <Text style={styles.role}>{ROLE_LABELS[o.role] ? t(ROLE_LABELS[o.role]) : o.role}</Text>
                </View>
                <View style={styles.ratingWrap}>
                  {o.averageRating !== null ? (
                    <>
                      <Stars value={o.averageRating} size={14} />
                      <Text style={styles.ratingText}>
                        {o.averageRating} ({o.ratingCount})
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.noRatings}>{t('noRatings')}</Text>
                  )}
                </View>
              </View>
              {!o.isSelf && (
                <Pressable
                  style={styles.rateBtn}
                  onPress={() => {
                    try { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                    openRating(o);
                  }}
                >
                  <Ionicons name="star-outline" size={16} color={colors.green} />
                  <Text style={styles.rateBtnText}>
                    {o.viewerRating ? t('updateRating') : t('rateOfficial')}
                  </Text>
                </Pressable>
              )}
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={Boolean(ratingTarget)} transparent animationType="slide" onRequestClose={() => setRatingTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('ratePrefix', { name: ratingTarget?.name || '' })}</Text>
            <Text style={styles.modalSub}>{ROLE_LABELS[ratingTarget?.role || ''] ? t(ROLE_LABELS[ratingTarget!.role]) : ratingTarget?.role}</Text>
            <View style={styles.starRow}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable
                  key={n}
                  onPress={() => setStars(n)}
                  style={styles.starBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t('starsA11y', { n })}
                >
                  <Ionicons
                    name={n <= stars ? 'star' : 'star-outline'}
                    size={36}
                    color={colors.orange}
                  />
                </Pressable>
              ))}
            </View>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder={t('commentPlaceholder')}
              placeholderTextColor="#98a8a0"
              value={comment}
              onChangeText={setComment}
              multiline
              maxLength={1000}
            />
            <PrimaryButton
              title={actions.submit.isPending ? t('submitting') : t('submitRating')}
              onPress={submit}
              disabled={actions.submit.isPending || stars < 1}
              loading={actions.submit.isPending}
            />
            <Pressable onPress={() => setRatingTarget(null)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  card: { gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 15, fontWeight: '800', color: c.ink },
  role: { fontSize: 12, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  ratingWrap: { alignItems: 'flex-end', gap: 2 },
  ratingText: { fontSize: 12, fontWeight: '700', color: c.muted },
  noRatings: { fontSize: 12, color: c.muted, fontStyle: 'italic' },
  rateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: c.green,
    borderRadius: 12,
    paddingVertical: 11,
    minHeight: 44,
  },
  rateBtnText: { color: c.green, fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalSub: { fontSize: 13, color: c.muted, marginTop: -8, textTransform: 'capitalize' },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
  starRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8 },
  starBtn: { padding: 6 },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
    backgroundColor: c.surface,
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
}));
