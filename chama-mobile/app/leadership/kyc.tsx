import React, { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { appConfirm, toastApi } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import {
  ActionButton,
  DeskScreen,
  EmptyNote,
  Field,
  KvRow,
  SectionLabel,
  fmtDate,
} from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

export default function LeadershipKycScreen() {
  const { t } = useI18n();
  const { activeWorkspace, role } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();

  const [reviewId, setReviewId] = useState<string | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const isReviewer = ['chairperson', 'treasurer'].includes((role || '').toLowerCase());

  const centerQuery = useQuery({
    queryKey: ['leadership-command-center', workspaceId],
    enabled: Boolean(workspaceId) && isReviewer,
    queryFn: () => leadershipApi.getCommandCenter(workspaceId!),
    staleTime: 60_000,
  });

  const pending: any[] = Array.isArray(centerQuery.data?.pendingKyc) ? centerQuery.data.pendingKyc : [];

  const memberName = (k: any) =>
    k?.membership_id?.user_id?.name || k?.membership_id?.user_id || t('memberFallback');
  const memberId = (k: any) => String(k?.membership_id?._id || k?.membership_id || '');

  const reviewMutation = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: 'verified' | 'rejected'; reason?: string }) =>
      leadershipApi.verifyKyc(workspaceId!, id, status, reason),
    onSuccess: (_d, vars) => {
      toastApi.success(vars.status === 'verified' ? t('kycVerified') : t('kycRejected'));
      queryClient.invalidateQueries({ queryKey: ['leadership-command-center', workspaceId] });
      setReviewId(null);
      setRejectMode(false);
      setRejectReason('');
    },
    onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('kycActionFailed')),
  });

  const openReview = (k: any) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setRejectMode(false);
    setRejectReason('');
    setReviewId(memberId(k));
  };

  const approve = async () => {
    if (!reviewId) return;
    const ok = await appConfirm(t('kycApproveTitle'), t('kycApproveMsg'), { confirmText: t('approve') });
    if (!ok) return;
    reviewMutation.mutate({ id: reviewId, status: 'verified' });
  };

  const submitReject = () => {
    if (!reviewId || !rejectReason.trim()) return;
    reviewMutation.mutate({ id: reviewId, status: 'rejected', reason: rejectReason.trim() });
  };

  return (
    <DeskScreen
      title={t('kycReviews')}
      subtitle={t('kycReviewsSub')}
      refreshing={centerQuery.isRefetching}
      onRefresh={() => centerQuery.refetch()}
    >
      {!isReviewer ? (
        <EmptyNote text={t('kycReviewerOnly')} />
      ) : pending.length === 0 ? (
        <EmptyNote text={t('kycNoPending')} />
      ) : (
        <View style={{ gap: 10 }}>
          <SectionLabel>{t('kycPendingCount', { count: pending.length })}</SectionLabel>
          {pending.map((k: any) => {
            const details = k.additional_details || {};
            return (
              <Card key={k._id} style={{ gap: 8 }}>
                <View style={styles.kycTopRow}>
                  <View style={styles.kycAvatar}>
                    <Ionicons name="id-card-outline" size={20} color="#7c3aed" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.kycName}>{memberName(k)}</Text>
                    <Text style={styles.kycSub}>
                      {k.id_number ? `${t('kycIdNumber')}: ${k.id_number} · ` : ''}
                      {t('kycSubmitted', { date: fmtDate(k.createdAt) })}
                    </Text>
                  </View>
                  <ActionButton label={t('review')} tone="primary" icon="eye-outline" onPress={() => openReview(k)} />
                </View>
                {Object.keys(details).length > 0 && (
                  <View style={styles.detailChips}>
                    {Object.entries(details).slice(0, 4).map(([key, value]) => (
                      <View key={key} style={styles.detailChip}>
                        <Text style={styles.detailChipText} numberOfLines={1}>
                          {key.replace(/_/g, ' ')}: {String(value)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </Card>
            );
          })}
        </View>
      )}

      <KycReviewModal
        membershipId={reviewId}
        rejectMode={rejectMode}
        rejectReason={rejectReason}
        onRejectMode={setRejectMode}
        onRejectReason={setRejectReason}
        onClose={() => { setReviewId(null); setRejectMode(false); setRejectReason(''); }}
        onApprove={approve}
        onReject={submitReject}
        busy={reviewMutation.isPending}
      />
    </DeskScreen>
  );
}

function KycReviewModal({
  membershipId,
  rejectMode,
  rejectReason,
  onRejectMode,
  onRejectReason,
  onClose,
  onApprove,
  onReject,
  busy,
}: {
  membershipId: string | null;
  rejectMode: boolean;
  rejectReason: string;
  onRejectMode: (v: boolean) => void;
  onRejectReason: (v: string) => void;
  onClose: () => void;
  onApprove: () => void;
  onReject: () => void;
  busy: boolean;
}) {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const docsQuery = useQuery({
    queryKey: ['kyc-documents', workspaceId, membershipId],
    enabled: Boolean(workspaceId && membershipId),
    queryFn: () => leadershipApi.getKycDocuments(workspaceId!, membershipId!),
    staleTime: 30_000,
  });

  const docs = docsQuery.data || {};
  const details = docs.additional_details || {};

  return (
    <Modal visible={!!membershipId} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable style={[styles.modalCard, { maxHeight: '90%' }]} onPress={() => {}}>
          <View style={styles.modalHeadRow}>
            <Text style={styles.modalTitle}>{t('kycReviewTitle')}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>

          {docsQuery.isLoading ? (
            <Text style={styles.modalSub}>{t('loadingEllipsis')}</Text>
          ) : docsQuery.isError ? (
            <Text style={styles.modalSub}>{t('kycDocsFailed')}</Text>
          ) : (
            <>
              <View style={styles.imageRow}>
                <View style={styles.imageCell}>
                  <Text style={styles.imageLabel}>{t('kycIdDocument')}</Text>
                  {docs.id_document_url ? (
                    <Image source={{ uri: docs.id_document_url }} style={styles.docImage} resizeMode="cover" />
                  ) : (
                    <View style={[styles.docImage, styles.docImageEmpty]}>
                      <Ionicons name="image-outline" size={24} color={colors.muted} />
                    </View>
                  )}
                </View>
                <View style={styles.imageCell}>
                  <Text style={styles.imageLabel}>{t('kycSelfie')}</Text>
                  {docs.selfie_url ? (
                    <Image source={{ uri: docs.selfie_url }} style={styles.docImage} resizeMode="cover" />
                  ) : (
                    <View style={[styles.docImage, styles.docImageEmpty]}>
                      <Ionicons name="person-outline" size={24} color={colors.muted} />
                    </View>
                  )}
                </View>
              </View>

              {docs.id_number ? <KvRow label={t('kycIdNumber')} value={docs.id_number} /> : null}
              {Object.keys(details).length > 0 && (
                <View style={{ gap: 2 }}>
                  <Text style={styles.modalSection}>{t('kycAdditionalDetails')}</Text>
                  {Object.entries(details).map(([key, value]) => (
                    <Text key={key} style={styles.modalLine}>
                      {key.replace(/_/g, ' ')}: {String(value)}
                    </Text>
                  ))}
                </View>
              )}

              {rejectMode && (
                <Field
                  label={t('kycRejectReason')}
                  value={rejectReason}
                  onChangeText={onRejectReason}
                  placeholder={t('kycRejectReasonPh')}
                  multiline
                />
              )}

              <View style={styles.modalBtnRow}>
                {!rejectMode ? (
                  <>
                    <ActionButton label={busy ? '…' : t('reject')} tone="danger" icon="close-circle-outline" onPress={() => onRejectMode(true)} disabled={busy} />
                    <ActionButton label={busy ? '…' : t('approve')} tone="primary" icon="checkmark-circle-outline" onPress={onApprove} disabled={busy} />
                  </>
                ) : (
                  <>
                    <ActionButton label={t('cancel')} tone="ghost" onPress={() => { onRejectMode(false); onRejectReason(''); }} />
                    <ActionButton label={busy ? '…' : t('kycConfirmReject')} tone="danger" onPress={onReject} disabled={busy || !rejectReason.trim()} />
                  </>
                )}
              </View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  kycTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kycAvatar: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: '#f5f0ff', alignItems: 'center', justifyContent: 'center',
  },
  kycName: { fontSize: 14, fontWeight: '800', color: c.ink },
  kycSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  detailChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  detailChip: { backgroundColor: c.paper, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  detailChipText: { fontSize: 10, fontWeight: '700', color: c.muted },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 460, backgroundColor: c.white, borderRadius: 20, padding: 18, gap: 10 },
  modalHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 16, fontWeight: '900', color: c.ink },
  modalSub: { fontSize: 13, color: c.muted },
  modalSection: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  modalLine: { fontSize: 12, color: c.ink },
  imageRow: { flexDirection: 'row', gap: 10 },
  imageCell: { flex: 1, gap: 4 },
  imageLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  docImage: { width: '100%', aspectRatio: 0.75, borderRadius: 12, backgroundColor: c.paper },
  docImageEmpty: { alignItems: 'center', justifyContent: 'center' },
  modalBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
}));
