import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import ScreenHeader from '../../src/components/ScreenHeader';
import ListItem from '../../src/components/ListItem';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { CHIP_TONES, StatusPill, type ChipTone } from '../../src/components/kit';
import EmptyState from '../../src/components/EmptyState';
import ContinueOnWebCard from '../../src/components/ContinueOnWebCard';
import { useCases, useCreateBurialCase, useMyBeneficiaries, useMyCoverage } from '../../src/features/burial/hooks';
import { useMembers } from '../../src/features/members/hooks';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { enqueueAction } from '../../src/offline/actionQueue';
import { BurialCaseType, CreateBurialCasePayload } from '../../src/features/burial/api';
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

// Beneficiary.relationship has more values than the case form — collapse
// them onto the relationship picker values the backend expects.
const depToRelationship = (rel?: string): string => {
  switch (rel) {
    case 'self': return 'self';
    case 'spouse': return 'spouse';
    case 'child':
    case 'adopted_child': return 'child';
    case 'parent':
    case 'parent_in_law':
    case 'grandparent': return 'parent';
    case 'sibling': return 'sibling';
    default: return 'dependant';
  }
};

const depName = (b: any) =>
  [b?.first_name, b?.other_names, b?.last_name].filter(Boolean).join(' ') || b?.full_name || '';

export default function BurialCasesScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;
  const params = useLocalSearchParams<{ tab?: string }>();
  const [filter, setFilter] = useState<'all' | 'active' | 'closed' | 'payouts'>(
    params.tab === 'payouts' ? 'payouts' : 'all'
  );
  const [search, setSearch] = useState('');
  const [showReport, setShowReport] = useState(false);
  const createCase = useCreateBurialCase();

  const casesQuery = useCases();

  const CLOSED_STATUSES = ['disbursed', 'closed', 'rejected', 'cancelled', 'confirmed'];
  // Cases somewhere in the payout pipeline — awaiting approval, sending,
  // settling, paid or failed. Powers the "Case Payouts" view linked from
  // the Welfare tab (mobile has no separate payouts screen for burial).
  const PAYOUT_STATUSES = ['awaiting_approval', 'processing', 'settlement_pending', 'paid', 'failed'];
  const allCases = casesQuery.data || [];
  const activeCases = allCases.filter((c: any) => !CLOSED_STATUSES.includes(c.status));
  const closedCases = allCases.filter((c: any) => CLOSED_STATUSES.includes(c.status));
  const payoutCases = allCases.filter((c: any) => PAYOUT_STATUSES.includes(c.payout?.status));
  const filterWord = filter === 'payouts' ? t('casePayouts') : t(filter === 'active' ? 'inProgressWord' : 'completedWord');

  const filteredByTab =
    filter === 'all' ? allCases
    : filter === 'active' ? activeCases
    : filter === 'closed' ? closedCases
    : payoutCases;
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

  const getStatusTone = (status: string): ChipTone => {
    switch (status) {
      case 'approved':
      case 'approved_for_payment':
      case 'payment_authorized': return 'green';
      case 'disbursed':
      case 'closed':
      case 'confirmed': return 'teal';
      case 'rejected':
      case 'cancelled': return 'red';
      default: return 'amber';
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterTabs}
        keyboardShouldPersistTaps="handled"
      >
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
        <Pressable
          style={[styles.filterTab, filter === 'payouts' && styles.filterTabActive]}
          onPress={() => setFilter('payouts')}
        >
          <Text style={[styles.filterTabText, filter === 'payouts' && styles.filterTabTextActive]}>
            {t('filterPayouts', { count: payoutCases.length })}
          </Text>
        </Pressable>
      </ScrollView>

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
              title={filter === 'all' ? t('noCases') : t('noFilteredCases', { filter: filterWord })}
              description={filter === 'all' ? t('noCasesDesc') : t('noFilteredCasesDesc', { filter: filterWord })}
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
                  iconColor={CHIP_TONES[getStatusTone(caseItem.status)].fg}
                  rightElement={
                    <StatusPill
                      label={(caseItem.status || 'reported').replace(/_/g, ' ')}
                      tone={getStatusTone(caseItem.status)}
                    />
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
        workspaceId={workspaceId}
      />
    </Screen>
  );
}

function ReportCaseModal({
  visible,
  onClose,
  onSubmitted,
  createCase,
  workspaceId,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmitted: () => void;
  createCase: ReturnType<typeof useCreateBurialCase>;
  workspaceId?: string;
}) {
  const { t } = useI18n();
  const { role: myRole, membershipId: myMembershipId } = useWorkspace();
  // Mirrors the backend rule: only these roles may file a case against
  // another member's coverage.
  const canReportForMember = ['chairperson', 'treasurer', 'secretary'].includes((myRole || '').toLowerCase());
  const [step, setStep] = useState(1);
  // Stable idempotency key for this report — survives retries and offline
  // queue replays so the backend never creates a duplicate case.
  const reportIdRef = React.useRef<string | null>(null);
  const newReportId = () =>
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const coverageQuery = useMyCoverage(visible && !canReportForMember);
  const membersQuery = useMembers();
  const [selectedMember, setSelectedMember] = useState<any | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const memberBensQuery = useMyBeneficiaries(
    String(selectedMember?._id || selectedMember?.id || ''),
    visible && canReportForMember && Boolean(selectedMember),
  );
  const dependants: any[] = (
    canReportForMember
      ? (memberBensQuery.data || [])
      : (coverageQuery.data?.dependants || [])
  ).filter((b: any) => b.eligibility_status !== 'deceased');
  // The members directory nests identity under the populated user_id —
  // top-level name/phone are not present on membership docs.
  const memberName = (m: any) => m?.user_id?.name || m?.name || '';
  const memberPhone = (m: any) => m?.user_id?.phone || m?.phone || '';
  const members: any[] = (membersQuery.data || []).filter((m: any) =>
    (m.status || 'active') === 'active' &&
    (!memberSearch.trim() ||
      memberName(m).toLowerCase().includes(memberSearch.trim().toLowerCase()) ||
      memberPhone(m).includes(memberSearch.trim()))
  );
  // Registered dependant chosen for this report, 'other' for someone not
  // on the cover list, or null while nothing is picked yet.
  const [selectedDep, setSelectedDep] = useState<any | 'other' | null>(null);
  const [relationship, setRelationship] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfDeath, setDateOfDeath] = useState('');
  const [claimantName, setClaimantName] = useState('');
  const [claimantPhone, setClaimantPhone] = useState('');
  const [claimantRelationship, setClaimantRelationship] = useState('spouse');

  const reset = () => {
    reportIdRef.current = null;
    setStep(1);
    setSelectedMember(null);
    setMemberSearch('');
    setSelectedDep(null);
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
    step === 1 ? Boolean(relationship) && (!canReportForMember || Boolean(selectedMember))
    : step === 2 ? Boolean(firstName.trim() && lastName.trim() && dateValid)
    : Boolean(claimantName.trim() && claimantPhone.trim());

  const submit = () => {
    const rel = RELATIONSHIPS.find((r) => r.value === relationship);
    if (!rel || !workspaceId) return;
    if (!reportIdRef.current) reportIdRef.current = newReportId();
    const depSelected = selectedDep && selectedDep !== 'other' ? selectedDep : null;
    const payload: CreateBurialCasePayload = {
      client_report_id: reportIdRef.current,
      case_type: rel.caseType,
      ...(canReportForMember && selectedMember
        ? { member: { membership_id: String(selectedMember._id || selectedMember.id || myMembershipId) } }
        : {}),
      deceased: {
        ...(depSelected ? { beneficiary_id: String(depSelected._id || depSelected.id) } : {}),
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
    };
    createCase.mutate(payload, {
      onSuccess: () => {
        appAlert(t('caseSubmitted'));
        reset();
        onSubmitted();
      },
      onError: (e: any) => {
        // No server response = offline. Queue the report for replay; the
        // client_report_id makes the replay idempotent on the backend.
        if (!e?.response) {
          void enqueueAction({
            label: `Burial case report — ${[firstName.trim(), lastName.trim()].filter(Boolean).join(' ') || 'case'}`,
            method: 'post',
            url: '/burial-chama/cases',
            body: {
              ...payload,
              chamaId: workspaceId,
              burial_chama_profile_id: workspaceId,
            },
          });
          appAlert(t('caseQueuedOffline'));
          reset();
          onSubmitted();
          return;
        }
        appAlert(t('caseSubmitError'), e?.response?.data?.message || e?.message);
      },
    });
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
            {step === 1 && canReportForMember && !selectedMember && (
              <>
                <Text style={styles.modalLabel}>{t('pickMemberPrompt')}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={t('memberSearchPh')}
                  placeholderTextColor={colors.muted}
                  value={memberSearch}
                  onChangeText={setMemberSearch}
                />
                <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
                  <View style={{ gap: 8 }}>
                    {members.map((m: any) => {
                      const mid = String(m._id || m.id);
                      const isSelf = mid === String(myMembershipId);
                      return (
                        <Pressable
                          key={mid}
                          style={styles.depRow}
                          onPress={() => { setSelectedMember(m); setSelectedDep(null); setRelationship(''); }}
                        >
                          <Ionicons name="person-circle-outline" size={22} color={colors.muted} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.depName} numberOfLines={1}>
                              {memberName(m) || memberPhone(m) || mid}{isSelf ? ` · ${t('memberSelf')}` : ''}
                            </Text>
                            {memberPhone(m) && memberName(m) ? <Text style={styles.depSub}>{memberPhone(m)}</Text> : null}
                          </View>
                          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                        </Pressable>
                      );
                    })}
                    {members.length === 0 && !membersQuery.isLoading && (
                      <Text style={styles.depSub}>{t('noMembersFound')}</Text>
                    )}
                  </View>
                </ScrollView>
              </>
            )}
            {step === 1 && !(canReportForMember && !selectedMember) && (
              <>
                {canReportForMember && selectedMember && (
                  <Pressable style={styles.depConfirmedCard} onPress={() => { setSelectedMember(null); setSelectedDep(null); setRelationship(''); }}>
                    <Ionicons name="person" size={18} color={colors.green} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.depConfirmedName}>
                        {t('reportingFor', { name: memberName(selectedMember) || memberPhone(selectedMember) || '' })}
                      </Text>
                      <Text style={styles.depConfirmedSub}>{t('tapToChangeMember')}</Text>
                    </View>
                    <Ionicons name="create-outline" size={16} color={colors.muted} />
                  </Pressable>
                )}
                <Text style={styles.modalLabel}>{t('relPrompt')}</Text>
                <View style={styles.chipWrap}>
                  {RELATIONSHIPS.map((r) => (
                    <Pressable
                      key={r.value}
                      style={[styles.chip, relationship === r.value && styles.chipActive]}
                      onPress={() => { setRelationship(r.value); setSelectedDep(null); }}
                    >
                      <Text style={[styles.chipText, relationship === r.value && styles.chipTextActive]}>
                        {t(r.labelKey)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {relationship && (
                  <View style={{ gap: 8, marginTop: 12 }}>
                    {dependants
                      .filter((b: any) => depToRelationship(b.relationship) === relationship)
                      .map((b: any) => {
                        const bid = String(b._id || b.id);
                        const selected = selectedDep && selectedDep !== 'other' && String(selectedDep._id || selectedDep.id) === bid;
                        const pending = b.eligibility_status === 'pending_verification';
                        return (
                          <Pressable
                            key={bid}
                            style={[styles.depRow, selected && styles.depRowActive]}
                            onPress={() => {
                              setSelectedDep(b);
                              setFirstName(b.first_name || '');
                              setLastName(b.last_name || '');
                            }}
                          >
                            <Ionicons name="person-circle-outline" size={22} color={selected ? colors.green : colors.muted} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.depName} numberOfLines={1}>{depName(b)}</Text>
                              <Text style={styles.depSub} numberOfLines={1}>
                                {pending ? t('pendingConfirmation') : t('registeredDependant')}
                              </Text>
                            </View>
                            {selected && <Ionicons name="checkmark-circle" size={18} color={colors.green} />}
                          </Pressable>
                        );
                      })}
                    <Pressable
                      style={[styles.depRow, selectedDep === 'other' && styles.depRowActive]}
                      onPress={() => { setSelectedDep('other'); setFirstName(''); setLastName(''); }}
                    >
                      <Ionicons name="person-add-outline" size={22} color={selectedDep === 'other' ? colors.green : colors.muted} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.depName}>{t('deceasedNotListed')}</Text>
                        <Text style={styles.depSub}>{t('deceasedNotListedSub')}</Text>
                      </View>
                      {selectedDep === 'other' && <Ionicons name="checkmark-circle" size={18} color={colors.green} />}
                    </Pressable>
                  </View>
                )}
              </>
            )}

            {step === 2 && (
              <>
                <Text style={styles.modalLabel}>{t('deceasedDetails')}</Text>
                {selectedDep && selectedDep !== 'other' ? (
                  <View style={styles.depConfirmedCard}>
                    <Ionicons name="checkmark-circle" size={18} color={colors.green} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.depConfirmedName}>{depName(selectedDep)}</Text>
                      <Text style={styles.depConfirmedSub}>{t('deceasedRegisteredNote')}</Text>
                    </View>
                  </View>
                ) : (
                  <>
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
                  </>
                )}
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
  depRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  depRowActive: {
    borderColor: c.green,
    backgroundColor: `${c.green}14`,
  },
  depName: {
    fontSize: 14,
    fontWeight: '700',
    color: c.ink,
  },
  depSub: {
    fontSize: 12,
    color: c.muted,
    marginTop: 1,
  },
  depConfirmedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: `${c.green}0D`,
    marginBottom: 4,
  },
  depConfirmedName: {
    fontSize: 14,
    fontWeight: '700',
    color: c.ink,
  },
  depConfirmedSub: {
    fontSize: 12,
    color: c.muted,
    marginTop: 1,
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
