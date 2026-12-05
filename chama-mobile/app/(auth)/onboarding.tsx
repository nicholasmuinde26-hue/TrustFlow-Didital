import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { useI18n } from '../../src/i18n/LanguageContext';
import ScreenHeader from '../../src/components/ScreenHeader';
import ContributionGroupRequest from '../../src/components/ContributionGroupRequest';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';

type EntityType = 'chama' | 'business' | 'contribution_group';

const ORG_FAMILIES = [
  { key: 'chama', types: [
    ['merry_go_round', 'Merry-go-round'], ['table_banking', 'Table banking'],
    ['investment_group', 'Investment group'], ['welfare', 'Welfare / burial'],
    ['housing', 'Housing group'], ['farmer_group', 'Farmer group'], ['custom', 'Other'],
  ]},
  { key: 'sacco', types: [
    ['community_sacco', 'Community SACCO'], ['employee_sacco', 'Employee SACCO'],
    ['farmer_sacco', 'Farmer SACCO'], ['housing_sacco', 'Housing SACCO'],
    ['investment_sacco', 'Investment SACCO'], ['custom', 'Other'],
  ]},
  { key: 'cooperative', types: [
    ['agricultural', 'Agricultural'], ['consumer', 'Consumer'],
    ['housing', 'Housing'], ['worker', 'Worker'], ['producer', 'Producer'], ['custom', 'Other'],
  ]},
] as const;

const BUSINESS_CATEGORIES = [
  ['retail', 'Retail'], ['rental', 'Rental'], ['restaurant', 'Restaurant'],
  ['service', 'Service'], ['other', 'Other'],
] as const;

const STATUS_COLORS: Record<string, string> = {
  PENDING: '#d97706', UNDER_REVIEW: '#2563eb', APPROVED: '#16a34a',
  REJECTED: '#dc2626', CANCELLED: '#6b7280',
};

export default function OnboardingScreen() {
  const { t } = useI18n();
  const { user, workspaces, logout } = useAuth();
  const { add } = useLocalSearchParams<{ add?: string }>();
  const isAddMode = add === '1';
  const insets = useSafeAreaInsets();
  const [entityType, setEntityType] = useState<EntityType>('chama');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [chamaKind, setChamaKind] = useState<'standard' | 'burial'>('standard');
  const [family, setFamily] = useState<string>('chama');
  const [orgType, setOrgType] = useState<string>('merry_go_round');
  const [bizCategory, setBizCategory] = useState<string>('other');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const requestsQuery = useQuery({
    queryKey: ['workspace-requests', 'my'],
    queryFn: async () => unwrap<any[]>(await api.get('/workspace-requests/my')) || [],
  });
  const pending = (requestsQuery.data || []).filter((r: any) =>
    ['PENDING', 'UNDER_REVIEW'].includes(r.status));

  useEffect(() => {
    if (workspaces.length > 0 && !isAddMode) {
      // Already has a workspace — nothing to onboard.
      router.replace('/(tabs)' as any);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(() => { void requestsQuery.refetch(); }, [requestsQuery]);

  const submit = async () => {
    if (!name.trim()) return appAlert(t('regErrTitle'), t('onbNameRequired'));
    if (entityType === 'chama' && !description.trim()) {
      return appAlert(t('regErrTitle'), t('onbDescRequired'));
    }
    setBusy(true);
    try {
      const body: Record<string, any> = {
        entityType,
        name: name.trim(),
        description: description.trim() || undefined,
      };
      if (entityType === 'chama') {
        body.category = chamaKind;
        body.organizationFamily = family;
        body.organizationType = orgType;
      } else if (entityType === 'business') {
        body.category = bizCategory;
      }
      await api.post('/workspace-requests', body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('onbSubmittedToast'));
      setSubmitted(true);
      setName(''); setDescription('');
      refresh();
    } catch (error: any) {
      appAlert(t('onbErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally { setBusy(false); }
  };

  const familyTypes = ORG_FAMILIES.find((f) => f.key === family)?.types || [];

  return (
    <Screen>
      <ScreenHeader title={t('onbTitle')} subtitle={t('onbSubtitle', { name: user?.name?.split(' ')[0] || '' })} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {workspaces.length > 0 && !isAddMode ? (
          <Card style={styles.card}>
            <Text style={styles.body}>{t('onbHasWorkspace')}</Text>
            <PrimaryButton title={t('onbGoToApp')} onPress={() => router.replace('/(tabs)' as any)} />
          </Card>
        ) : (
          <>
            {submitted && (
              <Card style={[styles.card, styles.successCard]}>
                <Ionicons name="checkmark-circle" size={28} color={colors.green} />
                <Text style={styles.successText}>{t('onbSubmitted')}</Text>
              </Card>
            )}

            {/* Pending requests */}
            {pending.length > 0 && (
              <>
                <Text style={styles.section}>{t('onbPending')}</Text>
                {pending.map((r: any) => (
                  <Card key={r._id} style={styles.requestRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.requestName}>{r.name}</Text>
                      <Text style={styles.requestMeta}>
                        {r.entityType === 'chama' ? t('onbTypeChama') : r.entityType === 'business' ? t('onbTypeBusiness') : t('onbTypeGroup')} · {r.requestNumber || ''}
                      </Text>
                    </View>
                    <View style={[styles.statusChip, { backgroundColor: `${STATUS_COLORS[r.status] || '#6b7280'}18` }]}>
                      <Text style={[styles.statusText, { color: STATUS_COLORS[r.status] || '#6b7280' }]}>
                        {r.status === 'PENDING' ? t('onbStatusPending') : t('onbStatusReview')}
                      </Text>
                    </View>
                  </Card>
                ))}
              </>
            )}

            {/* Personal Space — no workspace needed */}
            <Text style={styles.section}>{t('mePersonalSpace')}</Text>
            <Card style={styles.card}>
              <Text style={styles.body}>{t('mePersonalSpaceSub')}</Text>
              <Pressable
                style={styles.browseRow}
                onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push('/personal' as any); }}
                accessibilityRole="button"
              >
                <Ionicons name="wallet-outline" size={16} color={colors.green} />
                <Text style={styles.browseRowText}>{t('mePersonalSpace')}</Text>
              </Pressable>
            </Card>

            {/* Join existing */}
            <Text style={styles.section}>{t('onbJoinSection')}</Text>
            <Card style={styles.card}>
              <Text style={styles.body}>{t('onbJoinHint')}</Text>
              <PrimaryButton
                title={t('onbJoinBtn')}
                onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push('/join' as any); }}
              />
              <Pressable
                style={styles.browseRow}
                onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push('/browse-chamas' as any); }}
                accessibilityRole="button"
              >
                <Ionicons name="compass-outline" size={16} color={colors.green} />
                <Text style={styles.browseRowText}>{t('browseLink')}</Text>
              </Pressable>
            </Card>

            {/* Request new workspace */}
            <Text style={styles.section}>{t('onbCreateSection')}</Text>
            <Card style={styles.card}>
              <View style={styles.typeRow}>
                {(['chama', 'business', 'contribution_group'] as EntityType[]).map((et) => (
                  <Pressable
                    key={et}
                    style={[styles.typeChip, entityType === et && styles.typeChipActive]}
                    onPress={() => setEntityType(et)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: entityType === et }}
                  >
                    <Ionicons
                      name={et === 'chama' ? 'people-outline' : et === 'business' ? 'storefront-outline' : 'cash-outline'}
                      size={16}
                      color={entityType === et ? colors.green : colors.muted}
                    />
                    <Text
                      style={[styles.typeText, entityType === et && styles.typeTextActive]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {et === 'chama' ? t('onbTypeChama') : et === 'business' ? t('onbTypeBusiness') : t('onbTypeGroup')}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Field label={t('onbFieldName')} value={name} onChangeText={setName} placeholder={t('onbNamePlaceholder')} />

              {entityType === 'chama' ? (
                <>
                  <Field
                    label={t('onbFieldDesc')}
                    value={description}
                    onChangeText={setDescription}
                    placeholder={t('onbDescPlaceholder')}
                    multiline
                    numberOfLines={3}
                  />
                  <Text style={styles.fieldLabel}>{t('onbChamaKind')}</Text>
                  <View style={styles.chipWrap}>
                    {(['standard', 'burial'] as const).map((k) => (
                      <Pressable
                        key={k}
                        style={[styles.miniChip, chamaKind === k && styles.miniChipActive]}
                        onPress={() => setChamaKind(k)}
                      >
                        <Text style={[styles.miniChipText, chamaKind === k && styles.miniChipTextActive]}>
                          {k === 'standard' ? t('onbKindStandard') : t('onbKindBurial')}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>{t('onbFamily')}</Text>
                  <View style={styles.chipWrap}>
                    {ORG_FAMILIES.map((f) => (
                      <Pressable
                        key={f.key}
                        style={[styles.miniChip, family === f.key && styles.miniChipActive]}
                        onPress={() => { setFamily(f.key); setOrgType(f.types[0][0]); }}
                      >
                        <Text style={[styles.miniChipText, family === f.key && styles.miniChipTextActive]}>
                          {f.key === 'chama' ? 'Chama' : f.key === 'sacco' ? 'SACCO' : 'Cooperative'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>{t('onbOrgType')}</Text>
                  <View style={styles.chipWrap}>
                    {familyTypes.map(([key, label]) => (
                      <Pressable
                        key={key}
                        style={[styles.miniChip, orgType === key && styles.miniChipActive]}
                        onPress={() => setOrgType(key)}
                      >
                        <Text style={[styles.miniChipText, orgType === key && styles.miniChipTextActive]}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : entityType === 'business' ? (
                <>
                  <Text style={styles.fieldLabel}>{t('onbBizCategory')}</Text>
                  <View style={styles.chipWrap}>
                    {BUSINESS_CATEGORIES.map(([key, label]) => (
                      <Pressable
                        key={key}
                        style={[styles.miniChip, bizCategory === key && styles.miniChipActive]}
                        onPress={() => setBizCategory(key)}
                      >
                        <Text style={[styles.miniChipText, bizCategory === key && styles.miniChipTextActive]}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : (
                <>
                  <Field
                    label={t('onbFieldDesc')}
                    value={description}
                    onChangeText={setDescription}
                    placeholder={t('onbCgDescPlaceholder')}
                    multiline
                    numberOfLines={3}
                  />
                  <ContributionGroupRequest
                    name={name}
                    description={description}
                    onSubmitted={() => { setSubmitted(true); refresh(); }}
                  />
                </>
              )}

              {entityType !== 'contribution_group' && (
                <>
                  <PrimaryButton title={t('onbSubmit')} onPress={submit} loading={busy} />
                  <Text style={styles.reviewNote}>{t('onbReviewNote')}</Text>
                </>
              )}
            </Card>

            <Pressable onPress={async () => { await logout(); router.replace('/(auth)/welcome' as any); }} style={styles.signOut}>
              <Text style={styles.signOutText}>{t('meSignOut')}</Text>
            </Pressable>
            <Pressable onPress={() => router.replace('/(tabs)' as any)} style={styles.signOut}>
              <Text style={styles.skipText}>{t('onbSkip')}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 30 },
  section: { color: c.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1, marginTop: 7 },
  card: { padding: 16, gap: 12 },
  body: { color: c.ink, fontSize: 14, lineHeight: 21 },
  successCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderColor: `${c.green}55`, backgroundColor: c.mint },
  successText: { color: c.green, fontSize: 14, fontWeight: '800', flex: 1 },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  requestName: { color: c.ink, fontSize: 14, fontWeight: '800' },
  requestMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  statusChip: { borderRadius: 100, paddingVertical: 4, paddingHorizontal: 10 },
  statusText: { fontSize: 11, fontWeight: '800' },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: {
    flexGrow: 1, flexBasis: '30%', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, paddingHorizontal: 6, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  typeChipActive: { borderColor: c.green, backgroundColor: c.mint },
  typeText: { color: c.ink, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  typeTextActive: { color: c.green },
  fieldLabel: { color: c.muted, fontSize: 12, fontWeight: '800', marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  miniChipActive: { borderColor: c.green, backgroundColor: c.mint },
  miniChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  miniChipTextActive: { color: c.green },
  reviewNote: { color: c.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  browseRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 10, marginTop: 4,
  },
  browseRowText: { color: c.green, fontSize: 14, fontWeight: '800' },
  signOut: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
  signOutText: { color: c.red, fontSize: 15, fontWeight: '800' },
  skipText: { color: c.muted, fontSize: 13, fontWeight: '700' },
}));
