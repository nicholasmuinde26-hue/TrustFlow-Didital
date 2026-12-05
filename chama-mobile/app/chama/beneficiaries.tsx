import React, { useMemo, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, Field, Label, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useBeneficiaries, useMyBeneficiaries, useAddBeneficiary, useVerifyBeneficiary } from '../../src/features/burial/hooks';
import { Beneficiary } from '../../src/features/burial/api';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../../src/components/DialogHost';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const RELATIONSHIPS: { value: string; labelKey: I18nKey }[] = [
  { value: 'spouse', labelKey: 'relSpouse' },
  { value: 'child', labelKey: 'relChild' },
  { value: 'adopted_child', labelKey: 'relAdoptedChild' },
  { value: 'parent', labelKey: 'relParent' },
  { value: 'parent_in_law', labelKey: 'relParentInLaw' },
  { value: 'dependant', labelKey: 'relDependant' },
];

const GENDERS: { value: string; labelKey: I18nKey }[] = [
  { value: 'female', labelKey: 'genderFemale' },
  { value: 'male', labelKey: 'genderMale' },
  { value: 'other', labelKey: 'genderOther' },
];

const EMPTY_FORM = {
  first_name: '', last_name: '', relationship: 'spouse',
  date_of_birth: '', gender: '', phone: '', national_id: '', residence: '',
};

function fullName(b: Beneficiary) {
  return [b.first_name, b.other_names, b.last_name].filter(Boolean).join(' ') || '';
}

// Accepts YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY → ISO date string.
// Returns null when the input can't be parsed into a real calendar date.
function normalizeDob(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  let y: number, m: number, d: number;
  let match = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    [, y, m, d] = match.map(Number);
  } else {
    match = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!match) return null;
    [, d, m, y] = match.map(Number);
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > new Date().getFullYear()) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function memberName(b: Beneficiary): string {
  const m = b.membership_id;
  if (m && typeof m === 'object') {
    const u = m.user_id;
    if (u && typeof u === 'object') {
      return [u.first_name, u.last_name].filter(Boolean).join(' ');
    }
  }
  return '';
}

export default function BeneficiariesScreen() {
  const { t } = useI18n();
  const { membershipId, isOfficial } = useWorkspace();
  const query = useBeneficiaries();
  const myQuery = useMyBeneficiaries(membershipId);
  const addMutation = useAddBeneficiary(membershipId);
  const verifyMutation = useVerifyBeneficiary();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const all = useMemo<Beneficiary[]>(() => query.data || [], [query.data]);
  const pending = useMemo(() => all.filter((b) => b.eligibility_status === 'pending_verification'), [all]);
  const mine = useMemo(() => myQuery.data || [], [myQuery.data]);
  const mineIds = useMemo(() => new Set(mine.map((b) => b._id)), [mine]);

  const beneficiaries = useMemo<Beneficiary[]>(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? all.filter(
          (b) =>
            fullName(b).toLowerCase().includes(q) ||
            (b.relationship || '').toLowerCase().includes(q) ||
            memberName(b).toLowerCase().includes(q)
        )
      : all;
    // Pending-first so officials see the review queue at the top.
    return [...list].sort((a, b) =>
      (a.eligibility_status === 'pending_verification' ? 0 : 1) -
      (b.eligibility_status === 'pending_verification' ? 0 : 1)
    );
  }, [all, search]);

  const set = (key: keyof typeof EMPTY_FORM) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const submitAdd = async () => {
    if (!membershipId) return;
    if (!form.first_name.trim() || !form.last_name.trim() || !form.date_of_birth || !form.gender) {
      return appAlert(t('addBeneficiaryTitle'), t('benefFormRequired'));
    }
    const dob = normalizeDob(form.date_of_birth);
    if (!dob) {
      return appAlert(t('addBeneficiaryTitle'), t('benefDobInvalid'));
    }
    try {
      await addMutation.mutateAsync({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        relationship: form.relationship,
        date_of_birth: dob,
        gender: form.gender,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.national_id.trim() ? { national_id: form.national_id.trim() } : {}),
        ...(form.residence.trim() ? { residence: form.residence.trim() } : {}),
      });
      toastApi.success(t('benefAddedPending'));
      setModalOpen(false);
      setForm(EMPTY_FORM);
    } catch (error: any) {
      appAlert(t('addBeneficiaryTitle'), error?.response?.data?.message || error?.message || t('tryAgain'));
    }
  };

  const act = async (b: Beneficiary, action: 'confirm' | 'reject') => {
    try {
      await verifyMutation.mutateAsync({ beneficiaryId: b._id, action });
      toastApi.success(action === 'confirm' ? t('benefConfirmed') : t('benefRejected'));
    } catch (error: any) {
      appAlert(t('pendingConfirmation'), error?.response?.data?.message || error?.message || t('tryAgain'));
    }
  };

  const statusChip = (status?: string) => {
    if (status === 'pending_verification') return { label: t('pending'), bg: '#FFF4E0', fg: '#B45309' };
    if (status === 'eligible') return { label: t('eligible'), bg: colors.mint, fg: colors.green };
    return { label: status || '', bg: '#F1F5F9', fg: colors.muted };
  };

  return (
    <Screen>
      <ScreenHeader title={t('beneficiaries')} subtitle={t('benefSub')} />

      {/* Pending confirmations — officials only */}
      {isOfficial && pending.length > 0 && (
        <View style={styles.pendingWrap}>
          <Text style={styles.pendingTitle}>{t('pendingConfirmation')}</Text>
          <Text style={styles.pendingSub}>{t('pendingConfirmationSub')}</Text>
          {pending.map((b) => (
            <Card key={b._id} style={styles.pendingCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{fullName(b) || t('beneficiaryFallback')}</Text>
                <Text style={styles.sub}>
                  {b.relationship ? `${b.relationship} · ` : ''}
                  {memberName(b) ? `${t('memberLabel')}: ${memberName(b)}` : ''}
                </Text>
              </View>
              <View style={styles.pendingActions}>
                <Pressable
                  style={({ pressed }) => [styles.actBtn, styles.confirmBtn, pressed && { opacity: 0.85 }]}
                  onPress={() => void act(b, 'confirm')}
                  disabled={verifyMutation.isPending}
                  accessibilityRole="button"
                >
                  <Ionicons name="checkmark" size={15} color="#fff" />
                  <Text style={styles.actBtnText}>{t('confirm')}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.actBtn, styles.rejectBtn, pressed && { opacity: 0.85 }]}
                  onPress={() => void act(b, 'reject')}
                  disabled={verifyMutation.isPending}
                  accessibilityRole="button"
                >
                  <Ionicons name="close" size={15} color={colors.red} />
                  <Text style={[styles.actBtnText, { color: colors.red }]}>{t('reject')}</Text>
                </Pressable>
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* My beneficiaries quick row */}
      {mine.length > 0 && (
        <View style={styles.mineRow}>
          <Ionicons name="heart-circle-outline" size={16} color={colors.green} />
          <Text style={styles.mineText}>
            {t('myBeneficiaries')}: {mine.length}
            {mine.some((b) => b.eligibility_status === 'pending_verification') ? ` · ${t('pending')}` : ''}
          </Text>
        </View>
      )}

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('benefSearchPh')}
          placeholderTextColor="#98a8a0"
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching || myQuery.isRefetching} onRefresh={() => { void query.refetch(); void myQuery.refetch(); }} tintColor={colors.green} />
        }
      >
        {membershipId && (
          <Pressable style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.9 }]} onPress={() => setModalOpen(true)} accessibilityRole="button">
            <Ionicons name="person-add-outline" size={18} color="#fff" />
            <Text style={styles.addBtnText}>{t('addBeneficiary')}</Text>
          </Pressable>
        )}

        {query.isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : query.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('benefLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={() => { void query.refetch(); }}
          />
        ) : beneficiaries.length === 0 ? (
          <EmptyState
            icon="people-circle-outline"
            title={search ? t('noMatches') : t('noBeneficiaries')}
            description={search ? t('noMatchesDesc') : t('noBeneficiariesDesc')}
          />
        ) : (
          beneficiaries.map((b) => {
            const chip = statusChip(b.eligibility_status);
            const owner = memberName(b);
            const isMine = mineIds.has(b._id);
            return (
              <Card key={b._id} style={styles.rowCard}>
                <View style={styles.avatar}>
                  <Ionicons name="person" size={18} color={colors.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{fullName(b) || t('beneficiaryFallback')}</Text>
                  <Text style={styles.sub}>
                    {[b.relationship, owner ? `${t('memberLabel')}: ${owner}` : '', isMine ? t('myBeneficiaries') : ''].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={[styles.chip, { backgroundColor: chip.bg }]}>
                  <Text style={[styles.chipText, { color: chip.fg }]}>{chip.label}</Text>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Add-beneficiary modal */}
      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{t('addBeneficiaryTitle')}</Text>
                  <Text style={styles.modalSub}>{t('addBeneficiarySub')}</Text>
                </View>
                <Pressable onPress={() => setModalOpen(false)} hitSlop={10} accessibilityRole="button">
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <Field label={t('firstNamePh')} value={form.first_name} onChangeText={set('first_name')} placeholder={t('firstNamePh')} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label={t('lastNamePh')} value={form.last_name} onChangeText={set('last_name')} placeholder={t('lastNamePh')} />
                  </View>
                </View>

                <View>
                  <Label>{t('relationshipLabel')}</Label>
                  <View style={styles.chipRow}>
                    {RELATIONSHIPS.map((r) => (
                      <Pressable
                        key={r.value}
                        style={[styles.relChip, form.relationship === r.value && styles.relChipActive]}
                        onPress={() => set('relationship')(r.value)}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.relChipText, form.relationship === r.value && styles.relChipTextActive]}>{t(r.labelKey)}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <Field label={t('dobLabel')} value={form.date_of_birth} onChangeText={set('date_of_birth')} placeholder="DD-MM-YYYY" keyboardType="numbers-and-punctuation" />

                <View>
                  <Label>{t('genderLabel')}</Label>
                  <View style={styles.chipRow}>
                    {GENDERS.map((g) => (
                      <Pressable
                        key={g.value}
                        style={[styles.relChip, form.gender === g.value && styles.relChipActive]}
                        onPress={() => set('gender')(g.value)}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.relChipText, form.gender === g.value && styles.relChipTextActive]}>{t(g.labelKey)}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <Text style={styles.optionalLabel}>{t('optionalDetails').toUpperCase()}</Text>
                <Field label={t('phonePh')} value={form.phone} onChangeText={set('phone')} placeholder="07XX XXX XXX" keyboardType="phone-pad" />
                <Field label={t('nationalIdPh')} value={form.national_id} onChangeText={set('national_id')} placeholder={t('nationalIdPh')} />
                <Field label={t('residencePh')} value={form.residence} onChangeText={set('residence')} placeholder={t('residencePh')} />
              </ScrollView>

              <PrimaryButton
                title={t('addBeneficiary')}
                onPress={() => void submitAdd()}
                loading={addMutation.isPending}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  pendingWrap: { paddingHorizontal: 16, gap: 8, marginBottom: 4 },
  pendingTitle: { color: c.ink, fontSize: 15, fontWeight: '900' },
  pendingSub: { color: c.muted, fontSize: 12, marginBottom: 4 },
  pendingCard: { padding: 12, gap: 8 },
  pendingActions: { flexDirection: 'row', gap: 8 },
  actBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10,
  },
  confirmBtn: { backgroundColor: c.green },
  rejectBtn: { backgroundColor: `${c.red}14`, borderWidth: 1, borderColor: `${c.red}30` },
  actBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  mineRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginHorizontal: 16, marginBottom: 10,
  },
  mineText: { color: c.green, fontSize: 12, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: c.white,
  },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: c.ink },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40, gap: 10 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 14, paddingVertical: 13,
  },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 15, fontWeight: '700', color: c.ink },
  sub: { fontSize: 12, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  chipText: { fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  row2: { flexDirection: 'row', gap: 10 },
  relChip: {
    paddingVertical: 9, paddingHorizontal: 14, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  relChipActive: { borderColor: c.green, backgroundColor: c.mint },
  relChipText: { color: c.ink, fontSize: 13, fontWeight: '700' },
  relChipTextActive: { color: c.green },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionalLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginTop: 6 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 28, maxHeight: '88%', gap: 12,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  modalTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  modalSub: { color: c.muted, fontSize: 12, marginTop: 2 },
}));
