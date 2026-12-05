import React, { useState } from 'react';
import { Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useI18n } from '../../src/i18n/LanguageContext';
import { appAlert, toastApi } from '../../src/components/DialogHost';
import { ThemeTokens } from '../../src/theme/tokens';

const REG_TYPES = ['self_help_group', 'cbo', 'sacco', 'society', 'company', 'informal', 'other'];
const PROFILE_FIELDS = ['tagline', 'description', 'purpose', 'location', 'contact_email', 'website'] as const;

function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.section}>{children.toUpperCase()}</Text>;
}

export default function WorkspaceSettingsScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const chamaId = activeWorkspace?._id || activeWorkspace?.id;
  const qc = useQueryClient();

  // ── Public profile ──────────────────────────────────────────────
  const profileQuery = useQuery({
    queryKey: ['chama-public-settings', chamaId],
    enabled: Boolean(chamaId),
    queryFn: async () => unwrap<any>(await api.get(`/chamas/${chamaId}/public-settings`)),
  });
  const [profile, setProfile] = useState<Record<string, any> | null>(null);
  const prof: any = profile ?? profileQuery.data ?? {};

  // ── Org KYC ─────────────────────────────────────────────────────
  const kycQuery = useQuery({
    queryKey: ['chama-org-kyc', chamaId],
    enabled: Boolean(chamaId),
    queryFn: async () => unwrap<any>(await api.get(`/chamas/${chamaId}/org-kyc`)),
  });
  const kyc: any = kycQuery.data;
  const [kycForm, setKycForm] = useState<Record<string, string> | null>(null);
  const [certUri, setCertUri] = useState<string | null>(null);
  const [certConfirmed, setCertConfirmed] = useState(false);
  const kf: Record<string, string> = kycForm ?? {
    legal_name: '', registration_type: 'self_help_group', registration_number: '',
    kra_pin: '', physical_address: '', contact_phone: '',
  };
  const setKf = (k: string, v: string) => setKycForm({ ...kf, [k]: v });

  // ── Invite link ─────────────────────────────────────────────────
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteLink, setInviteLink] = useState('');

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['chama-public-settings', chamaId] });
    qc.invalidateQueries({ queryKey: ['chama-org-kyc', chamaId] });
  };
  const onErr = (e: any) => appAlert(t('profErrTitle'), e?.response?.data?.message || t('loginErrSigninFallback'));

  const saveProfile = useMutation({
    mutationFn: () => api.put(`/chamas/${chamaId}/public-profile`, profile ?? {}),
    onSuccess: () => { toastApi.success(t('wsSaved')); refresh(); },
    onError: onErr,
  });
  const saveKyc = useMutation({
    mutationFn: () => api.post(`/chamas/${chamaId}/org-kyc`, {
      ...kf,
      certificate_url: certUri || undefined,
      officials_confirmed: certConfirmed,
    }),
    onSuccess: () => { toastApi.success(t('wsKycSubmitted')); setKycForm(null); setCertUri(null); setCertConfirmed(false); refresh(); },
    onError: onErr,
  });
  const createInvite = useMutation({
    mutationFn: () => api.post(`/chamas/${chamaId}/invitations`, {
      phone: invitePhone.trim() || undefined,
    }),
    onSuccess: (res: any) => {
      const data = unwrap<any>(res);
      const inv = data?.invitation || data?.data?.invitation || data;
      const path = data?.join_path || data?.data?.join_path;
      const token = inv?.token || data?.token || data?.data?.token;
      setInviteLink(path || (token ? `/join?token=${token}` : ''));
      toastApi.success(t('wsInviteCreated'));
    },
    onError: onErr,
  });

  const pickCertificate = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    const asset = result.canceled ? null : result.assets?.[0];
    if (asset?.base64) setCertUri(`data:image/jpeg;base64,${asset.base64}`);
  };

  const kycStatusColor = kyc?.status === 'verified' ? colors.green : kyc?.status === 'rejected' ? colors.red : '#d97706';

  return (
    <Screen>
      <ScreenHeader title={t('wsSettingsTitle')} subtitle={t('wsSettingsSub')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Invite link */}
        <SectionLabel>{t('wsInviteSection')}</SectionLabel>
        <Card style={styles.card}>
          <Text style={styles.hint}>{t('wsInviteHint')}</Text>
          <Field
            label={t('wsInvitePhone')}
            placeholder={t('wsInvitePhonePh')}
            value={invitePhone}
            onChangeText={setInvitePhone}
            keyboardType="phone-pad"
          />
          <PrimaryButton
            title={createInvite.isPending ? t('joinChecking') : t('wsInviteCreate')}
            onPress={() => createInvite.mutate()}
            loading={createInvite.isPending}
          />
          {inviteLink ? (
            <Pressable
              style={styles.linkBox}
              onPress={() => Share.share({ message: `${t('wsInviteShare')}: ${inviteLink}` })}
            >
              <Ionicons name="share-outline" size={18} color={colors.green} />
              <Text style={styles.linkText} numberOfLines={1}>{inviteLink}</Text>
            </Pressable>
          ) : null}
        </Card>

        {/* Public profile */}
        <SectionLabel>{t('wsProfileSection')}</SectionLabel>
        <Card style={styles.card}>
          {PROFILE_FIELDS.map((f) => (
            <Field
              key={f}
              label={t(`wsProf_${f}`)}
              placeholder={t(`wsProf_${f}Ph`)}
              value={(profile ?? prof)?.[f] ?? ''}
              onChangeText={(v) => setProfile({ ...(profile ?? prof ?? {}), [f]: v })}
              multiline={f === 'description' || f === 'purpose'}
            />
          ))}
          <Pressable
            style={styles.toggleRow}
            onPress={() => setProfile({ ...(profile ?? prof ?? {}), enabled: !((profile ?? prof)?.enabled) })}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{t('wsProfEnabled')}</Text>
              <Text style={styles.rowSub}>{t('wsProfEnabledSub')}</Text>
            </View>
            <View style={[styles.checkbox, Boolean((profile ?? prof)?.enabled) && styles.checkboxOn]}>
              {Boolean((profile ?? prof)?.enabled) ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
            </View>
          </Pressable>
          <PrimaryButton
            title={saveProfile.isPending ? t('joinChecking') : t('wsSaveProfile')}
            onPress={() => saveProfile.mutate()}
            loading={saveProfile.isPending}
          />
        </Card>

        {/* Org KYC */}
        <SectionLabel>{t('wsKycSection')}</SectionLabel>
        <Card style={styles.card}>
          {kycQuery.isLoading ? <Text style={styles.hint}>{t('joinChecking')}</Text> : kyc ? (
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, { backgroundColor: kycStatusColor }]} />
              <Text style={styles.statusText}>{t(`wsKyc_${kyc.status || 'none'}`)}</Text>
              {kyc.rejection_reason ? <Text style={styles.hint}>{kyc.rejection_reason}</Text> : null}
            </View>
          ) : (
            <Text style={styles.hint}>{t('wsKycNone')}</Text>
          )}

          {kyc?.status !== 'verified' ? (
            <>
              <Field label={t('wsKycLegal')} value={kf.legal_name} onChangeText={(v) => setKf('legal_name', v)} />
              <Text style={styles.label}>{t('wsKycRegType')}</Text>
              <View style={styles.chipRow}>
                {REG_TYPES.map((rt) => {
                  const active = kf.registration_type === rt;
                  return (
                    <Pressable key={rt} style={[styles.chip, active && styles.chipActive]} onPress={() => setKf('registration_type', rt)}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(`wsReg_${rt}`)}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Field label={t('wsKycRegNum')} value={kf.registration_number} onChangeText={(v) => setKf('registration_number', v)} />
              <Field label={t('wsKycPin')} value={kf.kra_pin} onChangeText={(v) => setKf('kra_pin', v)} autoCapitalize="characters" />
              <Field label={t('wsKycAddress')} value={kf.physical_address} onChangeText={(v) => setKf('physical_address', v)} multiline />
              <Field label={t('wsKycPhone')} value={kf.contact_phone} onChangeText={(v) => setKf('contact_phone', v)} keyboardType="phone-pad" />

              <Text style={styles.label}>{t('wsKycCert')}</Text>
              <Pressable style={styles.certBox} onPress={pickCertificate}>
                {certUri ? (
                  <Image source={{ uri: certUri }} style={styles.certImage} />
                ) : (
                  <View style={styles.certEmpty}>
                    <Ionicons name="cloud-upload-outline" size={24} color={colors.muted} />
                    <Text style={styles.hint}>{t('wsKycCertPh')}</Text>
                  </View>
                )}
              </Pressable>

              <Pressable style={styles.toggleRow} onPress={() => setCertConfirmed((v) => !v)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{t('wsKycConfirm')}</Text>
                  <Text style={styles.rowSub}>{t('wsKycConfirmSub')}</Text>
                </View>
                <View style={[styles.checkbox, certConfirmed && styles.checkboxOn]}>
                  {certConfirmed ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
                </View>
              </Pressable>

              <PrimaryButton
                title={saveKyc.isPending ? t('joinChecking') : t('wsKycSubmit')}
                onPress={() => {
                  if (!kf.legal_name.trim()) return appAlert(t('regErrTitle'), t('wsKycLegalReq'));
                  if (!certConfirmed) return appAlert(t('regErrTitle'), t('wsKycConfirmReq'));
                  saveKyc.mutate();
                }}
                loading={saveKyc.isPending}
              />
            </>
          ) : null}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 26 },
  section: { color: c.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1, marginTop: 7 },
  card: { padding: 14, gap: 10 },
  hint: { color: c.muted, fontSize: 13 },
  label: { color: c.muted, fontSize: 12, fontWeight: '800', marginTop: 4 },
  linkBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderColor: c.green, borderRadius: 10,
    padding: 10, backgroundColor: c.mint,
  },
  linkText: { flex: 1, color: c.green, fontSize: 13, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { color: c.ink, fontSize: 15, fontWeight: '800', textTransform: 'capitalize' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  rowTitle: { color: c.ink, fontSize: 15, fontWeight: '700' },
  rowSub: { color: c.muted, fontSize: 12, marginTop: 2 },
  checkbox: {
    width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: c.white,
  },
  checkboxOn: { backgroundColor: c.green, borderColor: c.green },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  chipActive: { borderColor: c.green, backgroundColor: c.mint },
  chipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: c.green },
  certBox: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    minHeight: 110, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  certImage: { width: '100%', height: 160 },
  certEmpty: { alignItems: 'center', gap: 6, padding: 16 },
}));
