import React, { useMemo, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import ScreenHeader from '@/src/components/ScreenHeader';
import { Card, Field, PrimaryButton, Screen, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { ThemeTokens } from '@/src/theme/tokens';

// Fields the chama can require on top of ID number + photos. Labels are
// i18n keys under `kycField*`; the backend only accepts these keys.
const KYC_FIELD_KEYS = ['date_of_birth', 'residential_area', 'occupation', 'next_of_kin_name', 'next_of_kin_phone'] as const;
type KycFieldKey = typeof KYC_FIELD_KEYS[number];

type PhotoSlot = 'selfie' | 'document';

export default function KycScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isChama = ['chama', 'burial-chama'].includes(String(activeWorkspace?.type || ''));
  const queryClient = useQueryClient();

  const [idNumber, setIdNumber] = useState('');
  const [selfie, setSelfie] = useState<string | null>(null);
  const [idDoc, setIdDoc] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, string>>({});

  const centerQuery = useQuery({
    queryKey: ['leadership-command-center', workspaceId],
    enabled: Boolean(workspaceId) && isChama,
    queryFn: () => leadershipApi.getCommandCenter(workspaceId!),
    staleTime: 60_000,
  });

  const kyc = centerQuery.data?.kyc || null;
  const profile = centerQuery.data?.profile || null;
  const required: KycFieldKey[] = useMemo(() => {
    const list = Array.isArray(profile?.kyc_requirements) ? profile.kyc_requirements : [];
    return KYC_FIELD_KEYS.filter((f) => list.includes(f));
  }, [profile]);

  const status = kyc?.status as string | undefined;
  const verified = status === 'verified';

  const pickImage = async (slot: PhotoSlot) => {
    const options = [
      { text: t('kycTakePhoto'), value: 'camera' as const },
      { text: t('kycChoosePhoto'), value: 'library' as const },
      { text: t('cancel'), value: 'cancel' as const },
    ];
    const choice = await new Promise<'camera' | 'library' | 'cancel'>((resolve) => {
      Alert.alert(t('kycAddPhoto'), undefined, [
        { text: options[0].text, onPress: () => resolve('camera') },
        { text: options[1].text, onPress: () => resolve('library') },
        { text: options[2].text, style: 'cancel', onPress: () => resolve('cancel') },
      ]);
    });
    if (choice === 'cancel') return;

    try {
      const perm = choice === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return appAlert(t('kycErrTitle'), t('kycPhotoPerm'));

      const result = choice === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 0.8, base64: false })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, base64: false });
      if (result.canceled || !result.assets?.[0]) return;

      const resized = await ImageManipulator.manipulateAsync(
        result.assets[0].uri,
        [{ resize: { width: 1200 } }],
        { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      if (!resized.base64) return;
      const uri = `data:image/jpeg;base64,${resized.base64}`;
      if (slot === 'selfie') setSelfie(uri); else setIdDoc(uri);
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
    } catch {
      appAlert(t('kycErrTitle'), t('kycPhotoErr'));
    }
  };

  const submitMutation = useMutation({
    mutationFn: () => leadershipApi.submitKyc(workspaceId!, {
      id_number: idNumber.trim(),
      selfie_url: selfie!,
      id_document_url: idDoc!,
      additional_details: details,
    }),
    onSuccess: () => {
      toastApi.success(t(verified ? 'kycResubmitDone' : 'kycSubmitDone'));
      queryClient.invalidateQueries({ queryKey: ['leadership-command-center', workspaceId] });
    },
    onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('kycSubmitFailed')),
  });

  const canSubmit =
    Boolean(workspaceId) && isChama && !verified && !centerQuery.isLoading &&
    idNumber.trim().length >= 4 && Boolean(selfie) && Boolean(idDoc) &&
    required.every((f) => String(details[f] || '').trim().length > 0) &&
    !submitMutation.isPending;

  const submit = () => {
    if (!canSubmit) return;
    submitMutation.mutate();
  };

  const statusPill = () => {
    if (!kyc) return { label: t('kycStatusNone'), color: 'muted' as const };
    if (verified) return { label: t('kycStatusVerified'), color: 'positive' as const };
    if (status === 'rejected') return { label: t('kycStatusRejected'), color: 'red' as const };
    return { label: t('kycStatusPending'), color: 'orange' as const };
  };
  const pill = statusPill();

  if (!isChama) {
    return (
      <>
        <ScreenHeader title={t('meKycTitle')} />
        <Screen>
          <Card style={styles.noteCard}>
            <Ionicons name="information-circle-outline" size={20} color="#98a8a0" />
            <Text style={styles.noteText}>{t('kycNotChama')}</Text>
          </Card>
        </Screen>
      </>
    );
  }

  return (
    <>
      <ScreenHeader title={t('meKycTitle')} subtitle={t('meKycSub')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen padBottom={false}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Status */}
            <Card style={styles.statusCard}>
              <View style={styles.statusRow}>
                <Ionicons
                  name={verified ? 'shield-checkmark' : status === 'rejected' ? 'shield-outline' : 'time-outline'}
                  size={22}
                  color={pill.color === 'positive' ? '#15803d' : pill.color === 'red' ? '#b91c1c' : pill.color === 'orange' ? '#b45309' : '#64748b'}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.statusLabel}>{pill.label}</Text>
                  {kyc?.created_at || kyc?.createdAt ? (
                    <Text style={styles.statusDate}>
                      {t('kycSubmittedOn', { date: new Date(kyc.created_at || kyc.createdAt).toLocaleDateString() })}
                    </Text>
                  ) : null}
                </View>
              </View>
              {status === 'rejected' && kyc?.rejection_reason ? (
                <View style={styles.rejectBox}>
                  <Text style={styles.rejectLabel}>{t('kycRejectionReason')}</Text>
                  <Text style={styles.rejectText}>{kyc.rejection_reason}</Text>
                </View>
              ) : null}
              {verified ? (
                <Text style={styles.lockedNote}>{t('kycVerifiedLocked')}</Text>
              ) : null}
            </Card>

            {/* Form */}
            {!verified && (
              <>
                <Text style={styles.section}>{t('kycFormTitle').toUpperCase()}</Text>
                <Card style={styles.formCard}>
                  <Field
                    label={t('kycIdNumber')}
                    value={idNumber}
                    onChangeText={setIdNumber}
                    placeholder={t('kycIdNumberPh')}
                    keyboardType="number-pad"
                    maxLength={30}
                  />

                  <Text style={styles.photoLabel}>{t('kycSelfie')}</Text>
                  <PhotoPicker uri={selfie} label={t('kycSelfieHint')} onPress={() => pickImage('selfie')} />

                  <Text style={styles.photoLabel}>{t('kycIdDocument')}</Text>
                  <PhotoPicker uri={idDoc} label={t('kycIdDocHint')} onPress={() => pickImage('document')} />

                  {required.length > 0 && (
                    <>
                      <Text style={[styles.photoLabel, { marginTop: 16 }]}>{t('kycDetailsTitle')}</Text>
                      {required.map((field) => (
                        <Field
                          key={field}
                          label={t(`kycField_${field}` as any)}
                          value={details[field] || ''}
                          onChangeText={(v) => setDetails((d) => ({ ...d, [field]: v }))}
                          placeholder={t(`kycField_${field}_ph` as any)}
                        />
                      ))}
                    </>
                  )}
                </Card>

                <PrimaryButton
                  title={status ? t('kycResubmit') : t('kycSubmit')}
                  onPress={submit}
                  disabled={!canSubmit}
                  loading={submitMutation.isPending}
                />
                <Text style={styles.footNote}>{t('kycFootNote')}</Text>
              </>
            )}
          </ScrollView>
        </Screen>
      </KeyboardAvoidingView>
    </>
  );
}

function PhotoPicker({ uri, label, onPress }: { uri: string | null; label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.photoBox} onPress={onPress} accessibilityRole="button">
      {uri ? (
        <Image source={{ uri }} style={styles.photoImg} resizeMode="cover" />
      ) : (
        <View style={styles.photoEmpty}>
          <Ionicons name="camera-outline" size={26} color="#98a8a0" />
          <Text style={styles.photoEmptyText}>{label}</Text>
        </View>
      )}
      {uri ? (
        <View style={styles.photoBadge}>
          <Ionicons name="checkmark-circle" size={16} color="#15803d" />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  noteCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  noteText: { flex: 1, color: c.muted, fontSize: 14, lineHeight: 20 },
  statusCard: { padding: 14, gap: 10 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusLabel: { fontSize: 15, fontWeight: '700', color: c.ink },
  statusDate: { fontSize: 12, color: c.muted, marginTop: 2 },
  rejectBox: {
    backgroundColor: '#fef2f2', borderRadius: 10, padding: 10, gap: 4,
    borderWidth: 1, borderColor: '#fecaca',
  },
  rejectLabel: { fontSize: 11, fontWeight: '700', color: '#b91c1c', textTransform: 'uppercase', letterSpacing: 0.4 },
  rejectText: { fontSize: 13, color: '#7f1d1d' },
  lockedNote: { fontSize: 13, color: c.muted },
  section: { fontSize: 11, fontWeight: '700', color: c.muted, letterSpacing: 0.8, marginTop: 6 },
  formCard: { padding: 14, gap: 4 },
  photoLabel: { fontSize: 12, fontWeight: '600', color: c.muted, marginTop: 10, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.4 },
  photoBox: {
    borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: c.line,
    backgroundColor: c.paper, height: 160, marginBottom: 12,
  },
  photoImg: { width: '100%', height: '100%' },
  photoEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  photoEmptyText: { color: c.muted, fontSize: 13 },
  photoBadge: {
    position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 12, padding: 2,
  },
  footNote: { fontSize: 12, color: c.muted, textAlign: 'center', marginTop: 10, lineHeight: 17 },
}));
