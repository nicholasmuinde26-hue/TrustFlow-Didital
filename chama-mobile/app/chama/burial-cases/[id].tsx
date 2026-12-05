import React, { useState } from 'react';
import { Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useWorkspace } from '../../../src/workspace/WorkspaceContext';
import { burialApi } from '../../../src/features/burial/api';
import {
  canCalculateBenefit,
  canDisbursePayout,
  canRecordHomeVisit,
  canRequestPayout,
  canResolveFraudFlag,
  canTransitionStatus,
  canVerifyCaseDocument,
  canVoteOnCase,
  nextCaseStatuses,
} from '../../../src/features/burial/caseWorkflow';
import { useBurialCaseAction, useCase, useCaseLevyCollection } from '../../../src/features/burial/hooks';
import ScreenHeader from '../../../src/components/ScreenHeader';
import { SkeletonListItem } from '../../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../../src/components/ui';
import { CHIP_TONES, StatusPill, type ChipTone } from '../../../src/components/kit';
import EmptyState from '../../../src/components/EmptyState';
import { useI18n } from '../../../src/i18n/LanguageContext';
import { I18nKey } from '../../../src/constants/i18n';
import PaymentSheet, { type PaymentRequest } from '../../../src/features/payments/PaymentSheet';
import { ThemeTokens } from '../../../src/theme/tokens';

const CLOSED_STATUSES = ['disbursed', 'closed', 'rejected', 'cancelled', 'confirmed'];

// The benevolent payout journey — same stages the Leadership Desk shows.
const PAYOUT_JOURNEY: { key: I18nKey }[] = [
  { key: 'journeyReported' }, { key: 'journeyReview' }, { key: 'journeyVerified' },
  { key: 'journeyEligibility' }, { key: 'journeyBenefit' }, { key: 'journeyCommittee' },
  { key: 'journeyApproved' }, { key: 'journeyPayout' }, { key: 'journeyDisbursed' },
];
const JOURNEY_INDEX: Record<string, number> = {
  reported: 0, documents_pending: 0, under_review: 1, verified: 2,
  eligibility_check: 3, benefit_calculated: 4, committee_review: 5,
  approved: 6, payment_authorized: 7, disbursement: 8, confirmed: 8, closed: 8,
};
const DOC_TYPES = [
  'death_certificate', 'death_notification', 'member_id', 'national_id', 'deceased_id',
  'relationship_proof', 'chiefs_letter', 'hospital_document', 'burial_permit',
  'matanga_photo', 'other',
];

const ALLOWED_DOC_MIMES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
const MAX_DOC_BYTES = 2_800_000;

const mimeFromName = (name: string): string | null => {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return null;
};

const resolveDocMime = (pickerMime: string | null | undefined, name: string): string | null => {
  if (pickerMime && ALLOWED_DOC_MIMES.includes(pickerMime)) return pickerMime;
  return mimeFromName(name || '');
};

const humanize = (value?: string | null) =>
  String(value || '—').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const num = (value: any) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={infoStyles.row}>
      <Text style={infoStyles.label}>{label}</Text>
      <Text style={infoStyles.value}>{value}</Text>
    </View>
  );
}

const infoStyles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 6 },
  label: { fontSize: 13, color: c.muted, flexShrink: 0 },
  value: { fontSize: 13, fontWeight: '600', color: c.ink, textAlign: 'right', flexShrink: 1 },
}));

export default function BurialCaseDetailScreen() {
  const { t } = useI18n();
  const { role, membershipId } = useWorkspace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const caseAction = useBurialCaseAction(String(id));
  const [flagToResolve, setFlagToResolve] = useState<any>(null);
  const [flagReason, setFlagReason] = useState('');
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docType, setDocType] = useState('death_certificate');
  const [pickedDoc, setPickedDoc] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [docNotes, setDocNotes] = useState('');
  const [docBusy, setDocBusy] = useState(false);

  const caseQuery = useCase(String(id));

  const burialCase = caseQuery.data;
  const deceasedName =
    burialCase?.deceased?.full_name ||
    [burialCase?.deceased?.first_name, burialCase?.deceased?.other_names, burialCase?.deceased?.last_name]
      .filter(Boolean).join(' ') ||
    burialCase?.case_number ||
    t('caseFallback');

  const statusTone: ChipTone = (() => {
    const s = burialCase?.status;
    if (['approved', 'approved_for_payment', 'payment_authorized', 'disbursed', 'confirmed', 'closed'].includes(s)) return 'green';
    if (['rejected', 'cancelled'].includes(s)) return 'red';
    if (CLOSED_STATUSES.includes(s)) return 'teal';
    return 'amber';
  })();

  const benefit = num(burialCase?.benefit?.approved_amount ?? burialCase?.benefit?.calculated_amount ?? burialCase?.case_money?.approved_benefit);
  const money = burialCase?.case_money || {};
  const documents: any[] = Array.isArray(burialCase?.documents) ? burialCase.documents : [];
  const history: any[] = Array.isArray(burialCase?.status_history) ? burialCase.status_history : [];
  const fraudFlags: any[] = (burialCase?.fraud_flags || []).filter((f: any) => !f.resolved_at);
  const eligibility = burialCase?.eligibility || {};
  const memberRefId = burialCase?.member?.membership_id?._id || burialCase?.member?.membership_id;
  const ownClaim = Boolean(membershipId && memberRefId && String(memberRefId) === String(membershipId));
  const canVerifyClaim = canVerifyCaseDocument(role, ownClaim);
  const canResolveFlags = canResolveFraudFlag(role, ownClaim);
  const journeyIdx = JOURNEY_INDEX[burialCase?.status || ''];

  const runAction = (fn: () => Promise<unknown>, successMsg?: string) => {
    caseAction.mutate(fn, {
      onSuccess: () => { if (successMsg) appAlert(t('actionDone'), successMsg); },
      onError: (e: any) => appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || ''),
    });
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const mime = resolveDocMime(asset.mimeType, asset.name || '');
      if (!mime) {
        appAlert(t('unsupportedFile'));
        return;
      }
      if (asset.size && asset.size > MAX_DOC_BYTES) {
        appAlert(t('fileTooLarge'));
        return;
      }
      setPickedDoc({ uri: asset.uri, name: asset.name || 'document', mimeType: mime });
    } catch {
      appAlert(t('actionFailed'));
    }
  };

  const submitDocument = async () => {
    if (!pickedDoc || docBusy) return;
    setDocBusy(true);
    try {
      const file = new File(pickedDoc.uri);
      const base64 = await file.base64();
      const dataUri = `data:${pickedDoc.mimeType};base64,${base64}`;
      runAction(
        () => burialApi.addCaseDocuments(String(id), [{
          document_type: docType,
          document_url: dataUri,
          notes: docNotes.trim() || undefined,
        }]),
        t('docUploaded')
      );
      setDocModalOpen(false);
      setPickedDoc(null);
      setDocNotes('');
    } catch {
      appAlert(t('actionFailed'));
    } finally {
      setDocBusy(false);
    }
  };

  const moneyRows: { label: string; value: any; show: boolean }[] = [
    { label: t('moneyLevyExpected'), value: money.levy_expected, show: num(money.levy_expected) !== null && num(money.levy_expected) !== 0 },
    { label: t('moneyLevyCollected'), value: money.levy_collected, show: num(money.levy_collected) !== null && num(money.levy_collected) !== 0 },
    { label: t('moneyHarambee'), value: money.harambee_received, show: num(money.harambee_received) !== null && num(money.harambee_received) !== 0 },
    { label: t('moneyCostsPaid'), value: money.funeral_costs_paid, show: num(money.funeral_costs_paid) !== null && num(money.funeral_costs_paid) !== 0 },
    { label: t('moneyBenefitPaid'), value: money.benefit_paid, show: num(money.benefit_paid) !== null && num(money.benefit_paid) !== 0 },
  ];

  return (
    <Screen>
      <ScreenHeader title={t('caseDetail')} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={caseQuery.isRefetching} onRefresh={() => { caseQuery.refetch(); }} tintColor={colors.green} />
        }
      >
        {caseQuery.isLoading ? (
          <Card><SkeletonListItem /><SkeletonListItem /><SkeletonListItem /></Card>
        ) : caseQuery.isError || !burialCase ? (
          <EmptyState icon="medical-outline" title={t('caseLoadError')} description={t('tapToRetry')} />
        ) : (
          <>
            {/* Summary */}
            <Card style={styles.summaryCard}>
              <View style={styles.summaryTop}>
                <View style={[styles.statusDot, { backgroundColor: CHIP_TONES[statusTone].fg }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.deceasedName}>{deceasedName}</Text>
                  <Text style={styles.caseMeta}>
                    {burialCase.case_number || t('caseLabel')} · {humanize(burialCase.case_type)}
                  </Text>
                </View>
                <StatusPill label={humanize(burialCase.status)} tone={statusTone} />
              </View>
              {journeyIdx !== undefined && journeyIdx >= 0 && (
                <View style={styles.journeyRow}>
                  {PAYOUT_JOURNEY.map((stage, i) => (
                    <React.Fragment key={stage.key}>
                      {i > 0 && <View style={[styles.journeyLink, { backgroundColor: i <= journeyIdx ? colors.green : colors.line }]} />}
                      <View style={[styles.journeyPill, i === journeyIdx && styles.journeyPillActive, i < journeyIdx && styles.journeyPillDone]}>
                        <Text style={[styles.journeyPillText, i === journeyIdx && styles.journeyPillTextActive, i < journeyIdx && styles.journeyPillTextDone]} numberOfLines={1}>
                          {t(stage.key)}
                        </Text>
                      </View>
                    </React.Fragment>
                  ))}
                </View>
              )}
              <InfoRow label={t('reportedOn')} value={fmtDate(burialCase.reported_at)} />
              {burialCase.policy_version ? (
                <InfoRow label={t('policyVersion')} value={`v${burialCase.policy_version}`} />
              ) : null}
              {burialCase.rejection_reason ? (
                <InfoRow label={t('rejectionReason')} value={burialCase.rejection_reason} />
              ) : null}
              {burialCase.notes ? <InfoRow label={t('caseNotesLabel')} value={burialCase.notes} /> : null}
            </Card>

            {/* Deceased */}
            <Card style={styles.section}>
              <Text style={styles.sectionTitle}>{t('deceasedDetails')}</Text>
              <InfoRow label={t('relPrompt')} value={humanize(burialCase.deceased?.relationship_to_member)} />
              <InfoRow label={t('dateOfDeath')} value={fmtDate(burialCase.deceased?.date_of_death)} />
              {burialCase.deceased?.national_id ? (
                <InfoRow label="ID" value={String(burialCase.deceased.national_id)} />
              ) : null}
            </Card>

            {/* Claimant */}
            <Card style={styles.section}>
              <Text style={styles.sectionTitle}>{t('claimantContact')}</Text>
              <InfoRow label={t('claimantNamePh')} value={burialCase.claimant?.name} />
              {burialCase.claimant?.phone ? (
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    Linking.openURL(`tel:${burialCase.claimant.phone}`).catch(() => {});
                  }}
                >
                  <InfoRow label={t('claimantPhonePh')} value={burialCase.claimant.phone} />
                </Pressable>
              ) : null}
              <InfoRow label={t('claimantRelPrompt')} value={humanize(burialCase.claimant?.relationship)} />
            </Card>

            {/* Eligibility */}
            {eligibility.is_eligible !== null && eligibility.is_eligible !== undefined && (
              <Card style={styles.section}>
                <Text style={styles.sectionTitle}>{t('eligibilitySection')}</Text>
                <View style={styles.eligRow}>
                  <Text style={styles.eligLabel}>{t('eligibleLabel')}</Text>
                  <StatusPill label={eligibility.is_eligible ? t('eligibleYes') : t('eligibleNo')} tone={eligibility.is_eligible ? 'green' : 'red'} />
                </View>
                <InfoRow label={t('waitingPeriod')} value={eligibility.waiting_period_satisfied == null ? '—' : eligibility.waiting_period_satisfied ? t('yesWord') : t('noWord')} />
                <InfoRow label={t('contributionStatusLabel')} value={humanize(eligibility.contribution_status)} />
                <InfoRow label={t('arrearsImpact')} value={humanize(eligibility.arrears_impact)} />
                {(eligibility.reasons || []).length > 0 && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={styles.subLabel}>{t('eligibilityReasons')}</Text>
                    {eligibility.reasons.map((r: string, i: number) => (
                      <Text key={i} style={styles.reasonText}>• {humanize(r)}</Text>
                    ))}
                  </View>
                )}
              </Card>
            )}

            {/* Benefit */}
            <Card style={styles.section}>
              <Text style={styles.sectionTitle}>{t('benefitSection')}</Text>
              <InfoRow
                label={t('benefitAmount')}
                value={benefit != null ? formatKes(benefit) : t('toBeAssessed')}
              />
              {burialCase.benefit?.ex_gratia ? <InfoRow label="Ex gratia" value={t('yesWord')} /> : null}
              {moneyRows.some((r) => r.show) && (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.subLabel}>{t('moneyTrail')}</Text>
                  {moneyRows.filter((r) => r.show).map((r) => (
                    <InfoRow key={r.label} label={r.label} value={formatKes(num(r.value)!)} />
                  ))}
                </View>
              )}
            </Card>

            {/* Levy collection monitor */}
            <LevyCollectionCard caseId={String(id)} caseNumber={burialCase?.case_number} enabled={Boolean(money.levy_plan_id || money.levy_expected)} />

            {/* Payout */}
            {burialCase.payout?.status && burialCase.payout.status !== 'not_requested' && (
              <Card style={styles.section}>
                <Text style={styles.sectionTitle}>{t('payoutSection')}</Text>
                <InfoRow label={t('payoutStatusLabel')} value={humanize(burialCase.payout.status)} />
                <InfoRow label={t('recipientLabel')} value={burialCase.payout.recipient_name} />
              </Card>
            )}

            {/* Documents */}
            <Card style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>{t('documentsSection')} ({documents.length})</Text>
                <Pressable
                  style={styles.addDocBtn}
                  onPress={() => { setDocType('death_certificate'); setPickedDoc(null); setDocNotes(''); setDocModalOpen(true); }}
                >
                  <Ionicons name="add-circle-outline" size={16} color={colors.green} />
                  <Text style={styles.addDocText}>{t('addDocument')}</Text>
                </Pressable>
              </View>
              {documents.length === 0 ? (
                <Text style={styles.emptyText}>{t('noDocuments')}</Text>
              ) : (
                documents.map((doc: any, i: number) => (
                  <View key={doc._id || i}>
                    <Pressable
                      style={styles.docRow}
                      disabled={!doc.document_url}
                      onPress={() => doc.document_url && Linking.openURL(doc.document_url).catch(() => {})}
                    >
                      <Ionicons
                        name={DOC_TYPES.includes(doc.document_type) ? 'document-text-outline' : 'document-outline'}
                        size={18}
                        color={colors.muted}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.docType}>{humanize(doc.document_type)}</Text>
                        <Text style={styles.docMeta}>
                          {humanize(doc.status)}{doc.submitted_at ? ` · ${fmtDate(doc.submitted_at)}` : ''}
                        </Text>
                      </View>
                      {doc.document_url ? <Ionicons name="open-outline" size={16} color={colors.green} /> : null}
                    </Pressable>
                    {canVerifyClaim && ['submitted', 'pending', 'rejected'].includes(doc.status) && doc._id && (
                      <View style={styles.docActions}>
                        <Pressable
                          style={[styles.docActionBtn, { backgroundColor: `${colors.green}18` }]}
                          onPress={() => runAction(() => burialApi.verifyDocument(String(id), String(doc._id), true), t('docVerified'))}
                        >
                          <Ionicons name="checkmark" size={14} color={colors.green} />
                          <Text style={[styles.docActionText, { color: colors.green }]}>{t('verifyDoc')}</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.docActionBtn, { backgroundColor: `${colors.red}18` }]}
                          onPress={() => runAction(() => burialApi.verifyDocument(String(id), String(doc._id), false), t('docRejected'))}
                        >
                          <Ionicons name="close" size={14} color={colors.red} />
                          <Text style={[styles.docActionText, { color: colors.red }]}>{t('rejectDoc')}</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                ))
              )}
            </Card>

            {/* Fraud flags */}
            {fraudFlags.length > 0 && (
              <Card style={styles.section}>
                <Text style={styles.sectionTitle}>{t('fraudFlags')}</Text>
                {fraudFlags.map((f: any, i: number) => (
                  <View key={i} style={styles.flagRow}>
                    <Ionicons name="warning-outline" size={16} color={colors.orange} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.flagText}>{humanize(f.flag_type)}{f.note ? ` — ${f.note}` : ''}</Text>
                      {canResolveFlags && f._id && (
                        <Pressable
                          style={styles.flagResolveBtn}
                          onPress={() => { setFlagToResolve(f); setFlagReason(''); }}
                        >
                          <Text style={styles.flagResolveText}>{t('resolveFlag')}</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ))}
              </Card>
            )}

            {/* Progress timeline */}
            {history.length > 0 && (
              <Card style={styles.section}>
                <Text style={styles.sectionTitle}>{t('progressSection')}</Text>
                {history.map((h: any, i: number) => (
                  <View key={i} style={styles.historyRow}>
                    <View style={styles.historyDot} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyAction}>
                        {h.from ? `${humanize(h.from)} → ` : ''}{humanize(h.to)}
                      </Text>
                      <Text style={styles.historyMeta}>
                        {fmtDate(h.changed_at)}{h.note ? ` · ${h.note}` : ''}
                      </Text>
                    </View>
                  </View>
                ))}
              </Card>
            )}

            {/* Official actions */}
            <OfficialActions
              burialCase={burialCase}
              caseId={String(id)}
              role={role}
              membershipId={membershipId}
              ownClaim={ownClaim}
              busy={caseAction.isPending}
              runAction={runAction}
            />
          </>
        )}
      </ScrollView>

      {/* Resolve fraud flag */}
      <Modal visible={Boolean(flagToResolve)} transparent animationType="fade" onRequestClose={() => setFlagToResolve(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('resolveFlag')}</Text>
            <Text style={styles.modalLabel}>{t('flagResolveReasonPh')}</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder={t('flagResolveReasonPh')}
              placeholderTextColor={colors.muted}
              value={flagReason}
              onChangeText={setFlagReason}
              multiline
              maxLength={500}
            />
            <PrimaryButton
              title={t('confirm')}
              disabled={flagReason.trim().length < 8 || caseAction.isPending}
              loading={caseAction.isPending}
              onPress={() => {
                const flag = flagToResolve;
                setFlagToResolve(null);
                runAction(
                  () => burialApi.resolveFraudFlag(String(id), String(flag._id), flagReason.trim()),
                  t('flagResolved')
                );
              }}
            />
            <Pressable onPress={() => setFlagToResolve(null)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Add document */}
      <Modal visible={docModalOpen} transparent animationType="slide" onRequestClose={() => setDocModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('addDocument')}</Text>
            <Text style={styles.modalLabel}>{t('docTypeLabel')}</Text>
            <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled>
              <View style={styles.chipWrap}>
                {DOC_TYPES.map((type) => (
                  <Pressable
                    key={type}
                    style={[styles.transitionChip, docType === type && { backgroundColor: colors.green, borderColor: colors.green }]}
                    onPress={() => setDocType(type)}
                  >
                    <Text style={[styles.transitionChipText, docType === type && { color: colors.white }]}>
                      {humanize(type)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            <Pressable style={styles.filePickBtn} onPress={pickDocument}>
              <Ionicons name="cloud-upload-outline" size={18} color={colors.green} />
              <Text style={styles.filePickText} numberOfLines={1}>
                {pickedDoc ? pickedDoc.name : t('chooseFile')}
              </Text>
            </Pressable>

            <TextInput
              style={styles.input}
              placeholder={t('docNotesPh')}
              placeholderTextColor={colors.muted}
              value={docNotes}
              onChangeText={setDocNotes}
              maxLength={500}
            />

            <PrimaryButton
              title={docBusy ? t('submitting') : t('uploadDoc')}
              disabled={!pickedDoc || docBusy}
              loading={docBusy}
              onPress={submitDocument}
            />
            <Pressable onPress={() => setDocModalOpen(false)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const LEVY_STATUS_TONES: Record<string, ChipTone> = {
  paid: 'green',
  partially_paid: 'amber',
  overdue: 'red',
  pending: 'teal',
};

function LevyCollectionCard({ caseId, caseNumber, enabled }: { caseId: string; caseNumber?: string; enabled: boolean }) {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const levyQuery = useCaseLevyCollection(caseId, enabled);
  const data = levyQuery.data;
  if (!enabled || levyQuery.isLoading) return null;

  const totals = data?.totals;
  const members = Array.isArray(data?.members) ? data!.members : [];
  if (!data?.levy_plan_id && (!totals || totals.assessed === 0)) return null;

  const progress = Math.max(0, Math.min(100, Number(totals?.progress) || 0));
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  // The viewer's own unpaid levy share — members can settle it by STK push
  // straight from the case, same obligation engine as regular contributions.
  const myLevy = members.find((m) => m.is_self && Number(m.balance) > 0);
  const canPayLevy = Boolean(myLevy && workspaceId && data?.levy_plan_id);

  return (
    <Card style={styles.section}>
      <Text style={styles.sectionTitle}>{t('levyCollection')}</Text>
      {totals && totals.assessed > 0 ? (
        <>
          <View style={styles.levyBarTrack}>
            <View style={[styles.levyBarFill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.levyProgressText}>
            {t('collectedOf', {
              collected: formatKes(totals.collected),
              expected: formatKes(totals.expected),
            })} · {Math.round(progress)}%
          </Text>
          <InfoRow label={t('levyMembersAssessed')} value={String(totals.assessed)} />
          <InfoRow label={t('outstandingDues')} value={formatKes(totals.outstanding)} />
          {data?.due_date ? (
            <Text style={styles.levyMeta}>{t('dueDate', { date: fmtDate(data.due_date) })}</Text>
          ) : null}
          {members.length > 0 && (
            <ScrollView style={styles.levyList} nestedScrollEnabled>
              {members.map((m) => {
                const statusTone = LEVY_STATUS_TONES[m.status] || 'teal';
                return (
                  <View key={m.obligation_id} style={styles.levyRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.levyName}>
                        {m.member_name}{m.is_self ? ` (${t('you')})` : ''}
                      </Text>
                      <Text style={styles.levyMeta}>
                        {formatKes(m.expected)} due
                        {Number(m.balance) > 0 ? ` · ${formatKes(m.balance)} left` : ''}
                      </Text>
                    </View>
                    <StatusPill label={humanize(m.status)} tone={statusTone} />
                  </View>
                );
              })}
            </ScrollView>
          )}
          {canPayLevy && myLevy && (
            <Pressable
              style={styles.payLevyBtn}
              onPress={() => {
                try { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                setPayRequest({
                  product: 'contribution',
                  title: caseNumber ? `${t('levyCollection')} — ${caseNumber}` : t('levyCollection'),
                  workspaceId: String(workspaceId),
                  ownerType: 'Chama',
                  amount: Number(myLevy.balance),
                  fixedAmount: true,
                  obligationId: String(myLevy.obligation_id),
                  planId: String(data!.levy_plan_id),
                  accountReference: activeWorkspace?.name || undefined,
                  transactionDescription: `Case levy${caseNumber ? ` for ${caseNumber}` : ''}`,
                });
              }}
              accessibilityRole="button"
            >
              <Ionicons name="phone-portrait-outline" size={16} color={colors.white} />
              <Text style={styles.payLevyText}>{t('payCaseLevy')} · {formatKes(Number(myLevy.balance))}</Text>
            </Pressable>
          )}
        </>
      ) : (
        <Text style={styles.emptyText}>{t('levyNoLevies')}</Text>
      )}
      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => { setPayRequest(null); void levyQuery.refetch(); }}
      />
    </Card>
  );
}

function OfficialActions({
  burialCase,
  caseId,
  role,
  membershipId,
  ownClaim,
  busy,
  runAction,
}: {
  burialCase: any;
  caseId: string;
  role: string;
  membershipId?: string;
  ownClaim: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<unknown>, successMsg?: string) => void;
}) {
  const { t } = useI18n();
  const [statusTarget, setStatusTarget] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [exGratia, setExGratia] = useState(false);
  const [homeVisitOpen, setHomeVisitOpen] = useState(false);
  const [homeVisitNotes, setHomeVisitNotes] = useState('');

  const status = burialCase?.status;
  const canHomeVisit = canRecordHomeVisit(role, ownClaim);
  const canPayoutRequest = canRequestPayout(role, ownClaim, status);

  const nextStatuses = nextCaseStatuses(status).filter((target) => canTransitionStatus(role, status, target));

  const canCalculate = canCalculateBenefit(role, status);
  const canVote = canVoteOnCase(role, ownClaim, status);
  const votes: any[] = burialCase?.committee_review?.votes || [];
  const yesVotes = votes.filter((v) => v.vote === 'yes').length;
  const noVotes = votes.filter((v) => v.vote === 'no').length;
  const abstainVotes = votes.filter((v) => v.vote === 'abstain').length;
  const payout = burialCase?.payout || {};
  const showPayout = canPayoutRequest;
  const canSubmitPayout = payout.status === 'awaiting_approval' && canDisbursePayout(role, ownClaim, membershipId, burialCase?.payout?.approvals);

  const hasAny = nextStatuses.length > 0 || canCalculate || canVote || canHomeVisit || showPayout || canSubmitPayout;
  if (!hasAny) return null;

  const submitStatus = () => {
    if (!statusTarget) return;
    const target = statusTarget;
    const note = statusNote.trim();
    setStatusTarget(null);
    setStatusNote('');
    runAction(
      () => burialApi.updateCaseStatus(caseId, target, target === 'rejected' && note ? { rejection_reason: note } : note ? { notes: note } : {}),
      humanize(target)
    );
  };

  return (
    <>
      <Card style={styles.section}>
        <Text style={styles.sectionTitle}>{t('officialActions')}</Text>

        {canHomeVisit && (
          <View style={styles.actionBlock}>
            <InfoRow
              label={t('homeVisitLabel')}
              value={burialCase?.home_visit?.completed ? t('homeVisitDone') : t('homeVisitPending')}
            />
            <Pressable style={styles.actionBtn} onPress={() => { setHomeVisitNotes(burialCase?.home_visit?.notes || ''); setHomeVisitOpen(true); }}>
              <Ionicons name="home-outline" size={16} color={colors.green} />
              <Text style={styles.actionBtnText}>{burialCase?.home_visit?.completed ? t('editHomeVisit') : t('recordHomeVisit')}</Text>
            </Pressable>
          </View>
        )}

        {canCalculate && (
          <View style={styles.actionBlock}>
            <Pressable
              style={[styles.actionBtn, { marginBottom: 8 }]}
              disabled={busy}
              onPress={() => runAction(() => burialApi.calculateBenefit(caseId, exGratia), t('benefitCalculated'))}
            >
              <Ionicons name="calculator-outline" size={16} color={colors.green} />
              <Text style={styles.actionBtnText}>{t('calculateBenefit')}</Text>
            </Pressable>
            <Pressable style={styles.toggleRow} onPress={() => setExGratia((v) => !v)}>
              <View style={[styles.toggleBox, exGratia && styles.toggleBoxOn]}>
                {exGratia && <Ionicons name="checkmark" size={12} color={colors.white} />}
              </View>
              <Text style={styles.toggleText}>{t('exGratiaToggle')}</Text>
            </Pressable>
          </View>
        )}

        {canVote && (
          <View style={styles.actionBlock}>
            <Text style={styles.subLabel}>
              {t('committeeVote')} · {t('votesTally', { yes: yesVotes, no: noVotes, abstain: abstainVotes })}
              {burialCase?.committee_review?.quorum_met ? ` · ${t('quorumMet')}` : ''}
            </Text>
            <View style={styles.voteRow}>
              {(['yes', 'no', 'abstain'] as const).map((vote) => (
                <Pressable
                  key={vote}
                  style={[styles.voteBtn, vote === 'yes' && { backgroundColor: `${colors.green}18` }, vote === 'no' && { backgroundColor: `${colors.red}18` }]}
                  disabled={busy}
                  onPress={() => runAction(() => burialApi.submitCommitteeVote(caseId, vote), t('voteSubmitted'))}
                >
                  <Text style={[styles.voteBtnText, vote === 'yes' && { color: colors.green }, vote === 'no' && { color: colors.red }]}>
                    {t(vote === 'yes' ? 'voteYes' : vote === 'no' ? 'voteNo' : 'voteAbstain')}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {nextStatuses.length > 0 && (
          <View style={styles.actionBlock}>
            <Text style={styles.subLabel}>{t('moveCase')}</Text>
            <View style={styles.chipWrap}>
              {nextStatuses.map((target) => (
                <Pressable
                  key={target}
                  style={[styles.transitionChip, (target === 'rejected' || target === 'cancelled') && { borderColor: colors.red }]}
                  disabled={busy}
                  onPress={() => { setStatusTarget(target); setStatusNote(''); }}
                >
                  <Text style={[styles.transitionChipText, (target === 'rejected' || target === 'cancelled') && { color: colors.red }]}>
                    {humanize(target)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {showPayout && (
          <View style={styles.actionBlock}>
            <Text style={styles.subLabel}>{t('payoutActions')}</Text>
            {payout.status === 'not_requested' || !payout.status ? (
              <Pressable
                style={styles.actionBtn}
                disabled={busy}
                onPress={() => runAction(() => burialApi.requestPayoutApproval(caseId), t('payoutApprovalRequested'))}
              >
                <Ionicons name="paper-plane-outline" size={16} color={colors.green} />
                <Text style={styles.actionBtnText}>{t('requestPayoutApproval')}</Text>
              </Pressable>
            ) : payout.status === 'awaiting_approval' ? (
              <>
                <Text style={styles.payoutHint}>{t('payoutAwaitingHint')}</Text>
                {canSubmitPayout && (
                  <Pressable
                    style={styles.actionBtn}
                    disabled={busy}
                    onPress={() => runAction(() => burialApi.disburseBenefit(caseId), t('payoutSubmitted'))}
                  >
                    <Ionicons name="send-outline" size={16} color={colors.green} />
                    <Text style={styles.actionBtnText}>{t('submitPayout')}</Text>
                  </Pressable>
                )}
              </>
            ) : null}
          </View>
        )}
      </Card>

      {/* Status transition modal */}
      <Modal visible={Boolean(statusTarget)} transparent animationType="fade" onRequestClose={() => setStatusTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{statusTarget ? humanize(statusTarget) : ''}</Text>
            <Text style={styles.modalLabel}>
              {statusTarget === 'rejected' ? t('rejectReasonPh') : t('statusNotePh')}
            </Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder={statusTarget === 'rejected' ? t('rejectReasonPh') : t('statusNotePh')}
              placeholderTextColor={colors.muted}
              value={statusNote}
              onChangeText={setStatusNote}
              multiline
              maxLength={1000}
            />
            <PrimaryButton
              title={t('confirm')}
              disabled={(statusTarget === 'rejected' && statusNote.trim().length === 0) || busy}
              loading={busy}
              onPress={submitStatus}
            />
            <Pressable onPress={() => setStatusTarget(null)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Home visit modal */}
      <Modal visible={homeVisitOpen} transparent animationType="fade" onRequestClose={() => setHomeVisitOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('recordHomeVisit')}</Text>
            <Text style={styles.modalLabel}>{t('homeVisitNotesPh')}</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder={t('homeVisitNotesPh')}
              placeholderTextColor={colors.muted}
              value={homeVisitNotes}
              onChangeText={setHomeVisitNotes}
              multiline
              maxLength={1000}
            />
            <PrimaryButton
              title={t('markCompleted')}
              loading={busy}
              onPress={() => {
                setHomeVisitOpen(false);
                runAction(() => burialApi.recordHomeVisit(caseId, true, homeVisitNotes.trim()), t('homeVisitRecorded'));
              }}
            />
            {burialCase?.home_visit?.completed && (
              <Pressable
                style={{ marginTop: 8, alignItems: 'center' }}
                onPress={() => {
                  setHomeVisitOpen(false);
                  runAction(() => burialApi.recordHomeVisit(caseId, false, ''), t('homeVisitCleared'));
                }}
              >
                <Text style={styles.modalCancel}>{t('clearHomeVisit')}</Text>
              </Pressable>
            )}
            <Pressable onPress={() => setHomeVisitOpen(false)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, padding: 16, paddingBottom: 32 },
  summaryCard: { gap: 4 },
  summaryTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  journeyRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginBottom: 10 },
  journeyLink: { width: 10, height: 1, borderRadius: 1 },
  journeyPill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.surfaceAlt },
  journeyPillActive: { backgroundColor: colors.green },
  journeyPillDone: { backgroundColor: `${colors.green}1A` },
  journeyPillText: { fontSize: 9, fontWeight: '700', color: colors.muted },
  journeyPillTextActive: { color: colors.white },
  journeyPillTextDone: { color: colors.green },
  deceasedName: { fontSize: 17, fontWeight: '800', color: c.ink },
  caseMeta: { fontSize: 12, color: c.muted, marginTop: 2 },
  section: { gap: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: c.ink, marginBottom: 6 },
  subLabel: { fontSize: 12, fontWeight: '700', color: c.muted, marginTop: 8, marginBottom: 2 },
  eligRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  eligLabel: { fontSize: 13, color: c.muted },
  reasonText: { fontSize: 12, color: c.ink, lineHeight: 18 },
  emptyText: { fontSize: 13, color: c.muted, fontStyle: 'italic' },
  levyBarTrack: { height: 8, borderRadius: 4, backgroundColor: c.line, overflow: 'hidden', marginTop: 4 },
  levyBarFill: { height: '100%', borderRadius: 4, backgroundColor: c.green },
  levyProgressText: { fontSize: 12, fontWeight: '700', color: c.ink, marginTop: 6 },
  levyList: { maxHeight: 220, marginTop: 4 },
  levyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.line,
  },
  levyName: { fontSize: 13, fontWeight: '700', color: c.ink },
  levyMeta: { fontSize: 11, color: c.muted, marginTop: 1 },
  payLevyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: c.green,
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 10,
  },
  payLevyText: { color: colors.white, fontSize: 14, fontWeight: '800' },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.line,
  },
  docType: { fontSize: 13, fontWeight: '700', color: c.ink },
  docMeta: { fontSize: 11, color: c.muted, marginTop: 1 },
  flagRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  flagText: { flex: 1, fontSize: 13, color: c.ink, lineHeight: 18 },
  historyRow: { flexDirection: 'row', gap: 10, paddingVertical: 6 },
  historyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.green,
    marginTop: 5,
  },
  historyAction: { fontSize: 13, fontWeight: '700', color: c.ink },
  historyMeta: { fontSize: 11, color: c.muted, marginTop: 1 },
  docActions: { flexDirection: 'row', gap: 8, paddingBottom: 10, paddingLeft: 28 },
  docActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  docActionText: { fontSize: 12, fontWeight: '800' },
  flagResolveBtn: { marginTop: 4, alignSelf: 'flex-start' },
  flagResolveText: { fontSize: 12, fontWeight: '700', color: c.red },
  actionBlock: { marginTop: 10, gap: 8 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    alignSelf: 'flex-start',
  },
  actionBtnText: { fontSize: 13, fontWeight: '800', color: c.ink },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggleBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBoxOn: { backgroundColor: c.green, borderColor: c.green },
  toggleText: { fontSize: 13, fontWeight: '600', color: c.ink, flex: 1 },
  voteRow: { flexDirection: 'row', gap: 8 },
  voteBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
  },
  voteBtnText: { fontSize: 13, fontWeight: '800', color: c.ink },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  transitionChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  transitionChipText: { fontSize: 13, fontWeight: '700', color: c.ink },
  payoutHint: { fontSize: 12, color: c.muted, lineHeight: 17 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalLabel: { fontSize: 13, fontWeight: '600', color: c.muted },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
    backgroundColor: c.white,
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  addDocBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addDocText: { fontSize: 13, fontWeight: '700', color: c.green },
  filePickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: c.white,
  },
  filePickText: { flex: 1, fontSize: 14, fontWeight: '600', color: c.ink },
}));
