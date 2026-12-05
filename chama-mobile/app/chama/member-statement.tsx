import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import SectionHeader from '../../src/components/SectionHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Label, PrimaryButton, Screen, Value, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useNextOfKin, useReplaceNextOfKin } from '../../src/features/burial/hooks';
import { NextOfKinContact, NextOfKinContactInput } from '../../src/features/burial/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const COVERAGE_LABELS: Record<string, { key: I18nKey; color: string }> = {
  covered: { key: 'coverCovered', color: colors.positive },
  waiting_period: { key: 'coverWaiting', color: colors.orange },
  at_risk: { key: 'coverAtRisk', color: colors.orange },
  out_of_good_standing: { key: 'coverOutOfStanding', color: colors.red },
  lapsed: { key: 'coverLapsed', color: colors.red },
};

type KinDraft = {
  full_name: string;
  relationship: string;
  phone: string;
  national_id: string;
  share_percentage: string;
};

const EMPTY_KIN: KinDraft = { full_name: '', relationship: '', phone: '', national_id: '', share_percentage: '' };

function kinToDraft(contacts: NextOfKinContact[]): KinDraft[] {
  return contacts.map((c) => ({
    full_name: c.full_name || '',
    relationship: c.relationship || '',
    phone: c.phone || '',
    national_id: '', // API only returns last4 — ID must be re-entered on save
    share_percentage: String(c.share_percentage ?? ''),
  }));
}

export default function MemberStatementScreen() {
  const { t } = useI18n();
  const { membershipId } = useWorkspace();
  const kinQuery = useNextOfKin(membershipId);
  const replaceKin = useReplaceNextOfKin(membershipId);
  const [kinModalOpen, setKinModalOpen] = useState(false);

  const kinContacts = kinQuery.data || [];

  const statementQuery = useQuery({
    queryKey: ['member-balance', membershipId],
    enabled: Boolean(membershipId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/burial-chama/membership/${membershipId}/balance`));
      return res;
    },
    staleTime: 60_000,
  });

  const data = statementQuery.data;
  const coverage = data?.coverage;
  const cover = coverage ? COVERAGE_LABELS[coverage.status] || { key: 'statusPending' as I18nKey, color: colors.muted } : null;
  const dependants = Array.isArray(coverage?.dependants) ? coverage.dependants : [];

  return (
    <Screen>
      <ScreenHeader title={t('myStatement')} subtitle={t('memberStmtSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={statementQuery.isRefetching}
            onRefresh={() => { void statementQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {statementQuery.isLoading ? (
          <>
            <Card style={styles.summaryCard}>
              <LoadingSkeleton width={150} height={20} style={{ marginBottom: 12 }} />
              <LoadingSkeleton width={100} height={14} />
            </Card>
            <Card style={styles.historyCard}>
              <LoadingSkeleton width={200} height={16} style={{ marginBottom: 8 }} />
              <LoadingSkeleton width={150} height={14} />
            </Card>
          </>
        ) : statementQuery.isError ? (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorText}>{t('stmtLoadError')}</Text>
          </Card>
        ) : !data ? (
          <EmptyState
            icon="document-text-outline"
            title={t('noStatement')}
            description={t('noStatementDesc')}
          />
        ) : (
          <>
            {/* Balance summary */}
            <Card style={styles.summaryCard}>
              <Label>{t('outstandingDues')}</Label>
              <Value>{formatKes(data.balance ?? 0)}</Value>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('paid3mo')}</Text>
                  <Text style={styles.summaryValue}>{formatKes(data.paid ?? 0)}</Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('collectionRate')}</Text>
                  <Text style={styles.summaryValue}>{data.rate ?? 0}%</Text>
                </View>
              </View>
            </Card>

            {/* Burial cover */}
            <SectionHeader label={t('burialCover')} />
            <Card style={styles.coverCard}>
              {cover && (
                <View style={styles.coverTop}>
                  <Ionicons
                    name={cover.color === colors.red ? 'alert-circle' : cover.color === colors.orange ? 'time' : 'shield-checkmark'}
                    size={22}
                    color={cover.color}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.coverStatus, { color: cover.color }]}>{t(cover.key)}</Text>
                    {coverage?.lapse_reason ? (
                      <Text style={styles.coverReason}>{coverage.lapse_reason}</Text>
                    ) : null}
                  </View>
                </View>
              )}
              {coverage?.status === 'waiting_period' && coverage?.days_remaining != null && (
                <Text style={styles.coverMeta}>
                  {t('coverStartsIn', { days: coverage.days_remaining })}
                </Text>
              )}
              {(coverage?.arrears_amount ?? 0) > 0 && (
                <Text style={styles.coverMeta}>
                  {t('arrearsLine', { amount: formatKes(coverage.arrears_amount), months: coverage.arrears_months ?? 0 })}
                </Text>
              )}
              {coverage?.covered_since && (
                <Text style={styles.coverMeta}>
                  {t('coveredSince', { date: new Date(coverage.covered_since).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) })}
                </Text>
              )}
              {coverage?.household?.name && (
                <Text style={styles.coverMeta}>{t('householdLabel', { name: coverage.household.name })}</Text>
              )}
            </Card>

            {/* Dependants */}
            <SectionHeader label={t('dependantsLabel', { count: dependants.length })} />
            <Card style={styles.historyCard}>
              {dependants.length > 0 ? (
                dependants.map((d: any, index: number) => (
                  <View key={index} style={styles.historyItem}>
                    <View style={styles.historyLeft}>
                      <Text style={styles.historyTitle}>
                        {[d.first_name, d.last_name].filter(Boolean).join(' ') || t('dependantFallback')}
                      </Text>
                      <Text style={styles.historyDate}>{d.relationship || t('dependantFallback')}</Text>
                    </View>
                    <View style={[styles.chip, { backgroundColor: colors.mint }]}>
                      <Text style={styles.chipText}>{d.eligibility_status || t('eligible')}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <EmptyState
                  icon="heart-outline"
                  title={t('noDependants')}
                  description={t('noDependantsDesc')}
                  style={{ padding: 16 }}
                />
              )}
            </Card>

            {/* Next of kin — payout contacts and shares */}
            <SectionHeader label={t('nextOfKin')} />
            <Card style={styles.historyCard}>
              <View style={styles.kinHeader}>
                <Text style={styles.kinHint}>{t('nextOfKinSub')}</Text>
                <Pressable
                  style={styles.kinEditBtn}
                  onPress={() => setKinModalOpen(true)}
                  accessibilityRole="button"
                >
                  <Ionicons name="create-outline" size={14} color={colors.green} />
                  <Text style={styles.kinEditText}>{kinContacts.length ? t('editKin') : t('addKinContact')}</Text>
                </Pressable>
              </View>
              {kinQuery.isLoading ? (
                <LoadingSkeleton width="100%" height={44} />
              ) : kinContacts.length === 0 ? (
                <EmptyState
                  icon="people-outline"
                  title={t('noKin')}
                  description={t('noKinDesc')}
                  style={{ padding: 16 }}
                />
              ) : (
                kinContacts.map((c, index) => (
                  <View key={c._id || index} style={styles.historyItem}>
                    <View style={styles.historyLeft}>
                      <Text style={styles.historyTitle}>
                        {c.full_name}
                        {c.is_primary ? ` · ${t('kinPrimary')}` : ''}
                      </Text>
                      <Text style={styles.historyDate}>
                        {c.relationship} · {c.phone}
                        {c.national_id_last4 ? ` · ••••${c.national_id_last4}` : ''}
                      </Text>
                    </View>
                    <View style={[styles.chip, { backgroundColor: colors.mint }]}>
                      <Text style={styles.chipText}>{c.share_percentage}%</Text>
                    </View>
                  </View>
                ))
              )}
            </Card>
          </>
        )}
      </ScrollView>

      <KinEditorModal
        visible={kinModalOpen}
        onClose={() => setKinModalOpen(false)}
        contacts={kinContacts}
        saving={replaceKin.isPending}
        onSave={(contacts) => {
          replaceKin.mutate(contacts, {
            onSuccess: () => {
              appAlert(t('kinSaved'));
              setKinModalOpen(false);
            },
            onError: (e: any) => appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || ''),
          });
        }}
      />
    </Screen>
  );
}

function KinEditorModal({
  visible,
  onClose,
  contacts,
  saving,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  contacts: NextOfKinContact[];
  saving: boolean;
  onSave: (contacts: NextOfKinContactInput[]) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<KinDraft[]>([]);

  // Seed the draft each time the modal opens (render-time state adjustment).
  const [prevVisible, setPrevVisible] = useState(false);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      const seeded = kinToDraft(contacts);
      setDraft(seeded.length ? seeded : [{ ...EMPTY_KIN }]);
    }
  }

  const update = (i: number, patch: Partial<KinDraft>) =>
    setDraft((d) => d.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));

  const shareTotal = draft.reduce((sum, c) => sum + (Number(c.share_percentage) || 0), 0);
  const shareValid = Math.abs(shareTotal - 100) < 0.01;
  const allFieldsValid = draft.every(
    (c) => c.full_name.trim() && c.relationship.trim() && c.phone.trim() && c.national_id.trim() && Number(c.share_percentage) > 0
  );
  const canSave = draft.length >= 1 && draft.length <= 5 && allFieldsValid && shareValid && !saving;

  const splitEqually = () => {
    const n = draft.length;
    if (!n) return;
    const base = Math.floor(100 / n);
    setDraft((d) => d.map((c, i) => ({ ...c, share_percentage: String(i === n - 1 ? 100 - base * (n - 1) : base) })));
  };

  const submit = () => {
    onSave(
      draft.map((c) => ({
        full_name: c.full_name.trim(),
        relationship: c.relationship.trim(),
        phone: c.phone.trim(),
        national_id: c.national_id.trim(),
        share_percentage: Number(c.share_percentage),
      }))
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{t('nextOfKin')}</Text>
            <Pressable onPress={splitEqually} accessibilityRole="button">
              <Text style={styles.splitLink}>{t('kinSplitEqual')}</Text>
            </Pressable>
          </View>
          <Text style={styles.kinModalHint}>{t('kinIdReentry')}</Text>

          <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
            {draft.map((c, i) => (
              <View key={i} style={styles.kinCard}>
                <View style={styles.kinCardHeader}>
                  <Text style={styles.kinCardTitle}>{i === 0 ? t('kinPrimary') : `${t('nextOfKin')} ${i + 1}`}</Text>
                  {draft.length > 1 && (
                    <Pressable onPress={() => setDraft((d) => d.filter((_, idx) => idx !== i))} accessibilityRole="button">
                      <Ionicons name="trash-outline" size={16} color={colors.red} />
                    </Pressable>
                  )}
                </View>
                <TextInput style={styles.kinInput} placeholder={t('kinNamePh')} placeholderTextColor={colors.muted} value={c.full_name} onChangeText={(v) => update(i, { full_name: v })} maxLength={200} />
                <View style={styles.kinRow}>
                  <TextInput style={[styles.kinInput, { flex: 1 }]} placeholder={t('kinRelationshipPh')} placeholderTextColor={colors.muted} value={c.relationship} onChangeText={(v) => update(i, { relationship: v })} maxLength={100} />
                  <TextInput style={[styles.kinInput, { flex: 1 }]} placeholder={t('kinSharePh')} placeholderTextColor={colors.muted} value={c.share_percentage} onChangeText={(v) => update(i, { share_percentage: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" maxLength={6} />
                </View>
                <View style={styles.kinRow}>
                  <TextInput style={[styles.kinInput, { flex: 1 }]} placeholder={t('kinPhonePh')} placeholderTextColor={colors.muted} value={c.phone} onChangeText={(v) => update(i, { phone: v })} keyboardType="phone-pad" maxLength={30} />
                  <TextInput style={[styles.kinInput, { flex: 1 }]} placeholder={t('kinNationalIdPh')} placeholderTextColor={colors.muted} value={c.national_id} onChangeText={(v) => update(i, { national_id: v })} keyboardType="number-pad" maxLength={20} />
                </View>
              </View>
            ))}

            {draft.length < 5 && (
              <Pressable style={styles.addKinBtn} onPress={() => setDraft((d) => [...d, { ...EMPTY_KIN }])} accessibilityRole="button">
                <Ionicons name="add" size={16} color={colors.green} />
                <Text style={styles.addKinText}>{t('addKinContact')}</Text>
              </Pressable>
            )}
          </ScrollView>

          <Text style={[styles.shareTotal, !shareValid && shareTotal > 0 && { color: colors.red }]}>
            {shareValid ? t('kinSharesTotal', { total: shareTotal }) : t('kinSharesInvalid')}
          </Text>

          <View style={styles.modalActions}>
            <PrimaryButton title={saving ? t('submitting') : t('saveChanges')} onPress={submit} disabled={!canSave} loading={saving} />
          </View>
          <Pressable onPress={onClose} style={{ marginTop: 12, alignItems: 'center' }}>
            <Text style={styles.modalCancel}>{t('cancel')}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 24 },
  summaryCard: { padding: 16, gap: 16 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryItem: { flex: 1 },
  summaryLabel: { color: c.muted, fontSize: 12, marginBottom: 4 },
  summaryValue: { color: c.ink, fontSize: 15, fontWeight: '700' },
  coverCard: { padding: 16, gap: 10 },
  coverTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  coverStatus: { fontSize: 16, fontWeight: '800' },
  coverReason: { fontSize: 13, color: c.muted, marginTop: 2 },
  coverMeta: { fontSize: 13, color: c.muted },
  historyCard: { padding: 16 },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  historyLeft: { flex: 1 },
  historyTitle: { fontSize: 15, fontWeight: '600', color: c.ink },
  historyDate: { fontSize: 13, color: c.muted, marginTop: 4 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  chipText: { color: c.green, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  errorText: { color: c.red, fontSize: 14, fontWeight: '700' },
  // Next of kin
  kinHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  kinHint: { flex: 1, fontSize: 12, color: c.muted, marginRight: 8 },
  kinEditBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 100, backgroundColor: `${colors.green}14` },
  kinEditText: { color: colors.green, fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
  modalActions: { marginTop: 8 },
  splitLink: { color: colors.green, fontSize: 13, fontWeight: '800' },
  kinModalHint: { fontSize: 12, color: c.muted, lineHeight: 17 },
  kinCard: { borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12, gap: 8, marginBottom: 10 },
  kinCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kinCardTitle: { fontSize: 13, fontWeight: '800', color: c.ink },
  kinInput: { borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: c.ink, backgroundColor: c.white },
  kinRow: { flexDirection: 'row', gap: 8 },
  addKinBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: `${colors.green}55`, borderStyle: 'dashed', borderRadius: 12, paddingVertical: 12 },
  addKinText: { color: colors.green, fontSize: 13, fontWeight: '800' },
  shareTotal: { fontSize: 13, fontWeight: '800', color: c.ink, textAlign: 'center' },
}));
