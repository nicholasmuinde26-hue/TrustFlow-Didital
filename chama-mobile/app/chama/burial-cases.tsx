import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../src/auth/AuthContext';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import ListItem from '../../src/components/ListItem';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import ContinueOnWebCard from '../../src/components/ContinueOnWebCard';
import { useCreateBurialCase } from '../../src/features/burial/hooks';
import { BurialCaseType } from '../../src/features/burial/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const RELATIONSHIPS: { value: string; caseType: BurialCaseType; labelKey: I18nKey }[] = [
  { value: 'self', caseType: 'member_death', labelKey: 'relMember' },
  { value: 'spouse', caseType: 'spouse_death', labelKey: 'relSpouse' },
  { value: 'child', caseType: 'child_death', labelKey: 'relChild' },
  { value: 'parent', caseType: 'parent_death', labelKey: 'relParent' },
  { value: 'sibling', caseType: 'dependant_death', labelKey: 'relSibling' },
  { value: 'dependant', caseType: 'dependant_death', labelKey: 'relDependant' },
];

const CLAIMANT_RELATIONSHIPS: { value: string; labelKey: I18nKey }[] = [
  { value: 'spouse', labelKey: 'relSpouse' },
  { value: 'child', labelKey: 'relChild' },
  { value: 'parent', labelKey: 'relParent' },
  { value: 'sibling', labelKey: 'relSibling' },
  { value: 'other', labelKey: 'relOther' },
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function BurialCasesScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;
  const [filter, setFilter] = useState<'all' | 'active' | 'closed'>('all');
  const [search, setSearch] = useState('');
  const [showReport, setShowReport] = useState(false);
  const createCase = useCreateBurialCase();

  const casesQuery = useQuery({
    queryKey: ['burial-cases', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/burial-chama/chama/${workspaceId}/cases`));
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.cases)) return res.cases;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 30_000,
  });

  const CLOSED_STATUSES = ['disbursed', 'closed', 'rejected', 'cancelled', 'confirmed'];
  const allCases = casesQuery.data || [];
  const activeCases = allCases.filter((c: any) => !CLOSED_STATUSES.includes(c.status));
  const closedCases = allCases.filter((c: any) => CLOSED_STATUSES.includes(c.status));

  const filteredByTab = filter === 'all' ? allCases : filter === 'active' ? activeCases : closedCases;
  const query = search.trim().toLowerCase();
  const displayedCases = useMemo(() => {
    if (!query) return filteredByTab;
    return filteredByTab.filter((c: any) =>
      [c.case_number, c.deceased?.full_name, c.claimant?.name, c.case_type]
        .some((v) => String(v || '').toLowerCase().includes(query))
    );
  }, [filteredByTab, query]);

  const caseTitle = (c: any) =>
    c.deceased?.full_name ||
    [c.deceased?.first_name, c.deceased?.other_names, c.deceased?.last_name].filter(Boolean).join(' ') ||
    c.case_number ||
    t('caseFallback');

  const caseBenefit = (c: any) =>
    c.benefit?.total_amount ?? c.benefit?.amount ?? c.benefit_amount ?? null;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':
      case 'approved_for_payment':
      case 'payment_authorized': return colors.green;
      case 'disbursed':
      case 'closed':
      case 'confirmed': return colors.muted;
      case 'rejected':
      case 'cancelled': return colors.red;
      default: return colors.orange;
    }
  };

  return (
    <Screen>
      <ScreenHeader
        title={t('burialCases')}
        rightAction={{ icon: 'add', onPress: () => setShowReport(true) }}
      />

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('searchCasesPh')}
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')} accessibilityRole="button">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterTabs}>
        <Pressable
          style={[styles.filterTab, filter === 'all' && styles.filterTabActive]}
          onPress={() => setFilter('all')}
        >
          <Text style={[styles.filterTabText, filter === 'all' && styles.filterTabTextActive]}>
            {t('filterAllCount', { count: allCases.length })}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterTab, filter === 'active' && styles.filterTabActive]}
          onPress={() => setFilter('active')}
        >
          <Text style={[styles.filterTabText, filter === 'active' && styles.filterTabTextActive]}>
            {t('filterActive', { count: activeCases.length })}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterTab, filter === 'closed' && styles.filterTabActive]}
          onPress={() => setFilter('closed')}
        >
          <Text style={[styles.filterTabText, filter === 'closed' && styles.filterTabTextActive]}>
            {t('filterClosed', { count: closedCases.length })}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={casesQuery.isRefetching}
            onRefresh={() => { casesQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        <Card style={styles.list}>
          {casesQuery.isLoading ? (
            <>
              <SkeletonListItem />
              <SkeletonListItem />
              <SkeletonListItem />
            </>
          ) : displayedCases.length === 0 ? (
            <EmptyState
              icon="medical-outline"
              title={filter === 'all' ? t('noCases') : t('noFilteredCases', { filter: t(filter === 'active' ? 'inProgressWord' : 'completedWord') })}
              description={filter === 'all' ? t('noCasesDesc') : t('noFilteredCasesDesc', { filter: t(filter === 'active' ? 'inProgressWord' : 'completedWord') })}
              style={{ padding: 24 }}
            />
          ) : (
            displayedCases.map((caseItem: any) => {
              const benefit = caseBenefit(caseItem);
              return (
                <ListItem
                  key={caseItem._id || caseItem.id}
                  onPress={() => router.push(`/chama/burial-cases/${caseItem._id || caseItem.id}` as any)}
                  title={caseTitle(caseItem)}
                  subtitle={`${caseItem.case_number || t('caseLabel')}${caseItem.reported_at ? ` · ${new Date(caseItem.reported_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` : ''}${benefit != null ? ` · ${formatKes(benefit)}` : ''}`}
                  icon="medical-outline"
                  iconColor={getStatusColor(caseItem.status)}
                  rightElement={
                    <View style={[styles.statusBadge, { backgroundColor: `${getStatusColor(caseItem.status)}20` }]}>
                      <Text style={[styles.statusText, { color: getStatusColor(caseItem.status) }]}>
                        {(caseItem.status || 'reported').replace(/_/g, ' ')}
                      </Text>
                    </View>
                  }
                />
              );
            })
          )}
        </Card>

        {casesQuery.isError && (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorTitle}>{t('casesLoadError')}</Text>
              <Text style={styles.errorHint}>{t('tapToRetry')}</Text>
            </View>
          </Card>
        )}

        <ContinueOnWebCard
          title={t('caseMgmt')}
          description={t('caseMgmtDesc')}
          url={`https://app.chamamanager.co.ke/workspace/${workspaceId}/burial-cases`}
        />
      </ScrollView>

      <ReportCaseModal
        visible={showReport}
        onClose={() => setShowReport(false)}
        onSubmitted={() => setShowReport(false)}
        createCase={createCase}
      />
    </Screen>
  );
}

function ReportCaseModal({
  visible,
  onClose,
  onSubmitted,
  createCase,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmitted: () => void;
  createCase: ReturnType<typeof useCreateBurialCase>;
}) {
  const { t } = useI18n();
  const [step, setStep] = useState(1);
  const [relationship, setRelationship] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfDeath, setDateOfDeath] = useState('');
  const [claimantName, setClaimantName] = useState('');
  const [claimantPhone, setClaimantPhone] = useState('');
  const [claimantRelationship, setClaimantRelationship] = useState('spouse');

  const reset = () => {
    setStep(1);
    setRelationship('');
    setFirstName('');
    setLastName('');
    setDateOfDeath('');
    setClaimantName('');
    setClaimantPhone('');
    setClaimantRelationship('spouse');
  };

  const close = () => {
    reset();
    onClose();
  };

  const dateValid = DATE_RE.test(dateOfDeath) && dateOfDeath <= new Date().toISOString().slice(0, 10);
  const canContinue =
    step === 1 ? Boolean(relationship)
    : step === 2 ? Boolean(firstName.trim() && lastName.trim() && dateValid)
    : Boolean(claimantName.trim() && claimantPhone.trim());

  const submit = () => {
    const rel = RELATIONSHIPS.find((r) => r.value === relationship);
    if (!rel) return;
    createCase.mutate(
      {
        case_type: rel.caseType,
        deceased: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          relationship_to_member: relationship,
          date_of_death: dateOfDeath,
        },
        claimant: {
          name: claimantName.trim(),
          phone: claimantPhone.trim(),
          relationship: claimantRelationship,
        },
      },
      {
        onSuccess: () => {
          appAlert(t('caseSubmitted'));
          reset();
          onSubmitted();
        },
        onError: (e: any) => {
          appAlert(t('caseSubmitError'), e?.response?.data?.message || e?.message);
        },
      }
    );
  };

  const deceasedName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
  const relLabel = RELATIONSHIPS.find((r) => r.value === relationship)?.labelKey;
  const claimRelLabel = CLAIMANT_RELATIONSHIPS.find((r) => r.value === claimantRelationship)?.labelKey;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.modalBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{t('caseReportTitle')}</Text>
            <Text style={styles.modalStep}>{t('stepOf', { step, total: 3 })}</Text>
          </View>

          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
            {step === 1 && (
              <>
                <Text style={styles.modalLabel}>{t('relPrompt')}</Text>
                <View style={styles.chipWrap}>
                  {RELATIONSHIPS.map((r) => (
                    <Pressable
                      key={r.value}
                      style={[styles.chip, relationship === r.value && styles.chipActive]}
                      onPress={() => setRelationship(r.value)}
                    >
                      <Text style={[styles.chipText, relationship === r.value && styles.chipTextActive]}>
                        {t(r.labelKey)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {step === 2 && (
              <>
                <Text style={styles.modalLabel}>{t('deceasedDetails')}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={t('firstNamePh')}
                  placeholderTextColor={colors.muted}
                  value={firstName}
                  onChangeText={setFirstName}
                  maxLength={100}
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('lastNamePh')}
                  placeholderTextColor={colors.muted}
                  value={lastName}
                  onChangeText={setLastName}
                  maxLength={100}
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('dateOfDeath')}
                  placeholderTextColor={colors.muted}
                  value={dateOfDeath}
                  onChangeText={setDateOfDeath}
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                />
                {dateOfDeath.length > 0 && !dateValid && (
                  <Text style={styles.fieldError}>{t('dateInvalid')}</Text>
                )}
              </>
            )}

            {step === 3 && (
              <>
                <Text style={styles.modalLabel}>{t('claimantContact')}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={t('claimantNamePh')}
                  placeholderTextColor={colors.muted}
                  value={claimantName}
                  onChangeText={setClaimantName}
                  maxLength={200}
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('claimantPhonePh')}
                  placeholderTextColor={colors.muted}
                  value={claimantPhone}
                  onChangeText={setClaimantPhone}
                  keyboardType="phone-pad"
                  maxLength={20}
                />
                <Text style={styles.modalLabel}>{t('claimantRelPrompt')}</Text>
                <View style={styles.chipWrap}>
                  {CLAIMANT_RELATIONSHIPS.map((r) => (
                    <Pressable
                      key={r.value}
                      style={[styles.chip, claimantRelationship === r.value && styles.chipActive]}
                      onPress={() => setClaimantRelationship(r.value)}
                    >
                      <Text style={[styles.chipText, claimantRelationship === r.value && styles.chipTextActive]}>
                        {t(r.labelKey)}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.reviewCard}>
                  <Text style={styles.reviewTitle}>{t('reviewReport')}</Text>
                  <Text style={styles.reviewLine}>
                    {deceasedName || '—'} · {relLabel ? t(relLabel) : '—'} · {dateOfDeath || '—'}
                  </Text>
                  <Text style={styles.reviewSub}>
                    {claimantName || '—'} · {claimantPhone || '—'} · {claimRelLabel ? t(claimRelLabel) : '—'}
                  </Text>
                </View>
              </>
            )}
          </ScrollView>

          <View style={styles.modalActions}>
            {step > 1 && (
              <Pressable style={styles.backBtn} onPress={() => setStep((s) => s - 1)}>
                <Text style={styles.backBtnText}>{t('backLabel')}</Text>
              </Pressable>
            )}
            {step < 3 ? (
              <PrimaryButton
                title={t('nextStep')}
                onPress={() => setStep((s) => s + 1)}
                disabled={!canContinue}
              />
            ) : (
              <PrimaryButton
                title={createCase.isPending ? t('submitting') : t('submitCase')}
                onPress={submit}
                disabled={!canContinue || createCase.isPending}
                loading={createCase.isPending}
              />
            )}
          </View>
          <Pressable onPress={close} style={{ marginTop: 12, alignItems: 'center' }}>
            <Text style={styles.modalCancel}>{t('cancel')}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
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
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 100,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: 'center',
  },
  filterTabActive: {
    backgroundColor: c.green,
    borderColor: c.green,
  },
  filterTabText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  filterTabTextActive: {
    color: c.white,
  },
  list: {
    overflow: 'hidden',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'capitalize',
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
    color: c.muted,
    fontSize: 13,
    marginTop: 2,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: c.ink,
    padding: 0,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: c.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: c.ink,
  },
  modalStep: {
    fontSize: 12,
    fontWeight: '700',
    color: c.muted,
  },
  modalLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: c.muted,
    marginTop: 4,
  },
  modalCancel: {
    fontSize: 14,
    fontWeight: '600',
    color: c.muted,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  chipActive: {
    backgroundColor: c.green,
    borderColor: c.green,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
    color: c.muted,
  },
  chipTextActive: {
    color: c.white,
  },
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
  fieldError: {
    fontSize: 12,
    color: c.red,
    fontWeight: '600',
    marginTop: -4,
  },
  reviewCard: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 14,
    backgroundColor: c.muted + '14',
    padding: 14,
    gap: 4,
    marginTop: 8,
  },
  reviewTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: c.ink,
  },
  reviewLine: {
    fontSize: 14,
    color: c.ink,
    fontWeight: '600',
  },
  reviewSub: {
    fontSize: 12,
    color: c.muted,
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
  },
  backBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: c.muted,
  },
}));
