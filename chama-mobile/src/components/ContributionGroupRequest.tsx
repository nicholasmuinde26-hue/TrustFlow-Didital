import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import api from '../api/client';
import { appAlert, toastApi } from './DialogHost';
import { useI18n } from '../i18n/LanguageContext';
import { colors, Field, PrimaryButton, themedSheet } from './ui';
import { ThemeTokens } from '../theme/tokens';

const CG_TYPES = [
  ['party', 'cgTypeParty'], ['wedding', 'cgTypeWedding'], ['graduation', 'cgTypeGraduation'],
  ['funeral', 'cgTypeFuneral'], ['birthday', 'cgTypeBirthday'], ['emergency', 'cgTypeEmergency'],
  ['medical_emergency', 'cgTypeMedical'], ['fundraiser', 'cgTypeFundraiser'],
  ['community', 'cgTypeCommunity'], ['other', 'cgTypeOther'],
] as const;

const CG_VISIBILITY = [
  ['private', 'cgVisPrivate'], ['invite_only', 'cgVisInvite'], ['public', 'cgVisPublic'],
] as const;

const CG_PAYOUT_METHODS = [
  ['mpesa', 'cgPayMpesa'], ['paybill', 'cgPayPaybill'], ['till', 'cgPayTill'], ['bank', 'cgPayBank'],
] as const;

type Props = {
  name: string;
  description: string;
  onSubmitted?: () => void;
};

/** Contribution-group (standalone fundraiser) request form. Submits a
 *  `contribution_group` workspace request — the backend validates the
 *  organizer's national ID, payout details and visibility, then an admin
 *  reviews before the group is created. Free — no subscription involved. */
export default function ContributionGroupRequest({ name, description, onSubmitted }: Props) {
  const { t } = useI18n();
  const [cgType, setCgType] = useState<string>('other');
  const [cgTarget, setCgTarget] = useState('');
  const [cgBeneficiary, setCgBeneficiary] = useState('');
  const [cgLocation, setCgLocation] = useState('');
  const [cgVisibility, setCgVisibility] = useState<string>('invite_only');
  const [cgNationalId, setCgNationalId] = useState('');
  const [cgPayoutMethod, setCgPayoutMethod] = useState<string>('mpesa');
  const [cgPayoutAccount, setCgPayoutAccount] = useState('');
  const [cgPayoutDetail, setCgPayoutDetail] = useState('');
  const [cgEndDate, setCgEndDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [today] = useState(() => new Date());
  const [pickerDefault] = useState(() => new Date(Date.now() + 7 * 86400000));

  const onDateChange = (event: DateTimePickerEvent, selected?: Date) => {
    setShowDatePicker(Platform.OS === 'ios');
    if (event.type === 'set' && selected) setCgEndDate(selected);
  };

  const submit = async () => {
    if (!name.trim()) return appAlert(t('regErrTitle'), t('onbNameRequired'));
    if (cgNationalId.trim().length < 5) return appAlert(t('regErrTitle'), t('onbCgIdRequired'));
    if (!cgPayoutAccount.trim()) return appAlert(t('regErrTitle'), t('onbCgPayoutRequired'));
    if (cgPayoutMethod === 'mpesa' && cgPayoutDetail.trim().length < 9) {
      return appAlert(t('regErrTitle'), t('onbCgMpesaRequired'));
    }
    if (['paybill', 'till', 'bank'].includes(cgPayoutMethod) && cgPayoutDetail.trim().length < 4) {
      return appAlert(t('regErrTitle'), t('onbCgAccountRequired'));
    }
    if (cgEndDate && cgEndDate.getTime() <= Date.now()) {
      return appAlert(t('regErrTitle'), t('onbCgDateFuture'));
    }
    setBusy(true);
    try {
      const target = Number(cgTarget);
      await api.post('/workspace-requests', {
        entityType: 'contribution_group',
        name: name.trim(),
        description: description.trim() || undefined,
        contributionGroupDetails: {
          type: cgType,
          targetAmount: Number.isFinite(target) && target > 0 ? target : 0,
          beneficiary: cgBeneficiary.trim(),
          location: cgLocation.trim(),
          visibility: cgVisibility,
          nationalIdNumber: cgNationalId.trim(),
          contributionEndDate: cgEndDate ? cgEndDate.toISOString() : null,
          payout: {
            method: cgPayoutMethod,
            accountName: cgPayoutAccount.trim(),
            ...(cgPayoutMethod === 'mpesa'
              ? { phone: cgPayoutDetail.trim() }
              : { paybill: cgPayoutDetail.trim() }),
          },
        },
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('onbSubmittedToast'));
      onSubmitted?.();
    } catch (error: any) {
      appAlert(t('onbErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.fieldLabel}>{t('cgPurpose')}</Text>
      <View style={styles.chipWrap}>
        {CG_TYPES.map(([key, labelKey]) => (
          <Pressable
            key={key}
            style={[styles.miniChip, cgType === key && styles.miniChipActive]}
            onPress={() => setCgType(key)}
          >
            <Text style={[styles.miniChipText, cgType === key && styles.miniChipTextActive]}>{t(labelKey)}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field
            label={t('cgTarget')}
            value={cgTarget}
            onChangeText={setCgTarget}
            placeholder="e.g. 50000"
            keyboardType="number-pad"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={t('cgBeneficiary')} value={cgBeneficiary} onChangeText={setCgBeneficiary} placeholder={t('cgBeneficiaryPh')} />
        </View>
      </View>

      <Field label={t('cgLocation')} value={cgLocation} onChangeText={setCgLocation} placeholder={t('cgLocationPh')} />

      <Text style={styles.fieldLabel}>{t('cgVisibility')}</Text>
      <View style={styles.chipWrap}>
        {CG_VISIBILITY.map(([key, labelKey]) => (
          <Pressable
            key={key}
            style={[styles.miniChip, cgVisibility === key && styles.miniChipActive]}
            onPress={() => setCgVisibility(key)}
          >
            <Text style={[styles.miniChipText, cgVisibility === key && styles.miniChipTextActive]}>{t(labelKey)}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.fieldLabel}>{t('cgCloseDate')}</Text>
      <Pressable style={styles.dateBtn} onPress={() => setShowDatePicker(true)}>
        <Ionicons name="calendar-outline" size={18} color={colors.green} />
        <Text style={styles.dateText}>
          {cgEndDate
            ? cgEndDate.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
            : t('cgCloseDatePick')}
        </Text>
        {cgEndDate && (
          <Pressable onPress={() => setCgEndDate(null)} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </Pressable>
      {showDatePicker && (
        <DateTimePicker
          value={cgEndDate || pickerDefault}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          minimumDate={today}
          onChange={onDateChange}
        />
      )}

      <Field
        label={t('cgNationalId')}
        value={cgNationalId}
        onChangeText={setCgNationalId}
        placeholder={t('cgNationalIdPh')}
        keyboardType="number-pad"
        maxLength={10}
      />

      <Text style={styles.fieldLabel}>{t('cgPayoutMethod')}</Text>
      <View style={styles.chipWrap}>
        {CG_PAYOUT_METHODS.map(([key, labelKey]) => (
          <Pressable
            key={key}
            style={[styles.miniChip, cgPayoutMethod === key && styles.miniChipActive]}
            onPress={() => setCgPayoutMethod(key)}
          >
            <Text style={[styles.miniChipText, cgPayoutMethod === key && styles.miniChipTextActive]}>{t(labelKey)}</Text>
          </Pressable>
        ))}
      </View>

      <Field
        label={t('cgPayoutAccount')}
        value={cgPayoutAccount}
        onChangeText={setCgPayoutAccount}
        placeholder={t('cgPayoutAccountPh')}
      />
      <Field
        label={cgPayoutMethod === 'mpesa' ? t('cgPayoutPhone') : t('cgPayoutAccountNo')}
        value={cgPayoutDetail}
        onChangeText={setCgPayoutDetail}
        placeholder={cgPayoutMethod === 'mpesa' ? 'e.g. 0712 345 678' : 'e.g. 400200, Account Name'}
        keyboardType={cgPayoutMethod === 'mpesa' ? 'phone-pad' : 'number-pad'}
      />

      <PrimaryButton title={t('onbSubmit')} onPress={submit} loading={busy} />
      <Text style={styles.reviewNote}>{t('onbReviewNote')}</Text>
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  wrap: { gap: 12 },
  fieldLabel: { color: c.muted, fontSize: 12, fontWeight: '800', marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  miniChipActive: { borderColor: c.green, backgroundColor: c.mint },
  miniChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  miniChipTextActive: { color: c.green },
  row: { flexDirection: 'row', gap: 10 },
  dateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13,
  },
  dateText: { color: c.ink, fontSize: 14, fontWeight: '700', flex: 1 },
  reviewNote: { color: c.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
}));
