import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../src/auth/AuthContext';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { burialApi } from '../../src/features/burial/api';
import ScreenHeader from '../../src/components/ScreenHeader';
import ListItem from '../../src/components/ListItem';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const BOOKING_STATUS_COLOR: Record<string, string> = {
  confirmed: colors.green,
  issued: colors.orange,
  overdue: colors.red,
  returned: colors.muted,
  cancelled: colors.muted,
};

const EQUIPMENT_INITIAL = { name: '', quantity: '1', daily_rate: '', deposit_amount: '', description: '' };
const BOOKING_INITIAL = {
  equipment_id: '', hirer: '', phone: '', eventDate: '', days: '1',
  amount: '', payment_method: 'unpaid', payment_reference: '',
};
const PAY_METHODS: { value: string; labelKey: 'payMethod_unpaid' | 'payMethod_mpesa' | 'payMethod_cash' | 'payMethod_bank' }[] = [
  { value: 'unpaid', labelKey: 'payMethod_unpaid' },
  { value: 'mpesa', labelKey: 'payMethod_mpesa' },
  { value: 'cash', labelKey: 'payMethod_cash' },
  { value: 'bank', labelKey: 'payMethod_bank' },
];

export default function EquipmentHireScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const { role } = useWorkspace();
  const workspaceId = workspace?._id || workspace?.id;
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'equipment' | 'bookings'>('equipment');
  const [assetModal, setAssetModal] = useState(false);
  const [bookingModal, setBookingModal] = useState(false);
  const [assetForm, setAssetForm] = useState(EQUIPMENT_INITIAL);
  const [bookingForm, setBookingForm] = useState(BOOKING_INITIAL);
  const [busy, setBusy] = useState(false);

  const canManage = ['treasurer', 'chairperson'].includes(role);

  const equipmentQuery = useQuery({
    queryKey: ['equipment', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => burialApi.listEquipment(String(workspaceId)),
    staleTime: 30_000,
  });

  const bookingsQuery = useQuery({
    queryKey: ['equipment-bookings', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => burialApi.listEquipmentBookings(String(workspaceId)),
    staleTime: 30_000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['equipment', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['equipment-bookings', workspaceId] });
  };

  const assets = equipmentQuery.data || [];
  const bookings = bookingsQuery.data || [];

  const totalAssets = assets.reduce((sum: number, a: any) => sum + Number(a.quantity || 0), 0);
  const onHireCount = assets.reduce((sum: number, a: any) => sum + Number(a.on_hire || 0), 0);
  const monthKey = new Date().toISOString().slice(0, 7);
  const incomeThisMonth = bookings
    .filter((b: any) => String(b.createdAt || '').slice(0, 7) === monthKey && b.payment_method !== 'unpaid')
    .reduce((sum: number, b: any) => sum + Number(b.amount || 0), 0);

  const runMutation = async (fn: () => Promise<unknown>, successKey: I18nKey) => {
    setBusy(true);
    try {
      await fn();
      refresh();
      appAlert(t('actionDone'), t(successKey));
      return true;
    } catch (e: any) {
      appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || '');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitAsset = () =>
    runMutation(
      () => burialApi.createEquipment(String(workspaceId), {
        name: assetForm.name.trim(),
        quantity: Number(assetForm.quantity),
        daily_rate: Number(assetForm.daily_rate),
        deposit_amount: Number(assetForm.deposit_amount || 0),
        description: assetForm.description.trim(),
      }),
      'equipmentSaved'
    ).then((ok) => { if (ok) { setAssetModal(false); setAssetForm(EQUIPMENT_INITIAL); } });

  const assetValid = assetForm.name.trim().length >= 2
    && Number(assetForm.quantity) >= 1
    && Number.isFinite(Number(assetForm.daily_rate))
    && Number(assetForm.daily_rate) >= 0;

  const submitBooking = () =>
    runMutation(
      () => burialApi.createEquipmentBooking(String(workspaceId), {
        ...bookingForm,
        equipment_id: bookingForm.equipment_id,
        hirer: bookingForm.hirer.trim(),
        phone: bookingForm.phone.trim(),
        eventDate: bookingForm.eventDate,
        days: Number(bookingForm.days) || 1,
        amount: Number(bookingForm.amount),
        payment_method: bookingForm.payment_method,
        payment_reference: bookingForm.payment_reference.trim(),
      }),
      'bookingSaved'
    ).then((ok) => { if (ok) { setBookingModal(false); setBookingForm(BOOKING_INITIAL); } });

  const bookingValid = Boolean(bookingForm.equipment_id)
    && bookingForm.hirer.trim().length > 0
    && Boolean(bookingForm.eventDate)
    && Number(bookingForm.amount) >= 0
    && Number(bookingForm.days) >= 1;

  const markReturned = (bookingId: string) => {
    appAlert(t('markReturnedTitle'), t('markReturnedMsg'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('markReturned'),
        onPress: () => { runMutation(() => burialApi.returnEquipment(bookingId), 'returnRecorded'); },
      },
    ]);
  };

  return (
    <Screen>
      <ScreenHeader title={t('equipmentHire')} />

      {canManage && (
        <View style={styles.actionRow}>
          <Pressable style={styles.actionChip} onPress={() => setAssetModal(true)}>
            <Ionicons name="add" size={16} color={colors.green} />
            <Text style={styles.actionChipText}>{t('addEquipment')}</Text>
          </Pressable>
          <Pressable
            style={[styles.actionChip, !assets.length && { opacity: 0.5 }]}
            disabled={!assets.length}
            onPress={() => setBookingModal(true)}
          >
            <Ionicons name="calendar-outline" size={16} color={colors.green} />
            <Text style={styles.actionChipText}>{t('recordHire')}</Text>
          </Pressable>
        </View>
      )}

      {/* Stats */}
      <View style={styles.statsRow}>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{totalAssets}</Text>
          <Text style={styles.statLabel}>{t('statAssets')}</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{onHireCount}</Text>
          <Text style={styles.statLabel}>{t('statOnHire')}</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue} numberOfLines={1}>{formatKes(incomeThisMonth)}</Text>
          <Text style={styles.statLabel}>{t('statIncomeMonth')}</Text>
        </Card>
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterTabs}>
        <Pressable
          style={[styles.filterTab, filter === 'equipment' && styles.filterTabActive]}
          onPress={() => setFilter('equipment')}
        >
          <Text style={[styles.filterTabText, filter === 'equipment' && styles.filterTabTextActive]}>
            {t('tabEquipment')} ({assets.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterTab, filter === 'bookings' && styles.filterTabActive]}
          onPress={() => setFilter('bookings')}
        >
          <Text style={[styles.filterTabText, filter === 'bookings' && styles.filterTabTextActive]}>
            {t('tabBookings')} ({bookings.length})
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={equipmentQuery.isRefetching || bookingsQuery.isRefetching}
            onRefresh={refresh}
            tintColor={colors.green}
          />
        }
      >
        {filter === 'equipment' ? (
          <Card style={styles.list}>
            {equipmentQuery.isLoading ? (
              <><SkeletonListItem /><SkeletonListItem /><SkeletonListItem /></>
            ) : assets.length === 0 ? (
              <EmptyState icon="cube-outline" title={t('noEquipment')} description={t('noEquipmentDesc')} style={{ padding: 24 }} />
            ) : (
              assets.map((a: any) => (
                <ListItem
                  key={a._id}
                  title={a.name || t('equipmentFallback')}
                  subtitle={`${t('availableCount', { count: a.available_quantity ?? a.quantity ?? 0 })} · ${formatKes(a.daily_rate)}${a.deposit_amount ? ` · ${t('depositLabel')} ${formatKes(a.deposit_amount)}` : ''}`}
                  icon="cube-outline"
                  iconColor={colors.green}
                  rightElement={
                    <Text style={styles.qtyText}>{a.on_hire ? `${a.on_hire}/${a.quantity}` : `×${a.quantity}`}</Text>
                  }
                />
              ))
            )}
          </Card>
        ) : (
          <Card style={styles.list}>
            {bookingsQuery.isLoading ? (
              <><SkeletonListItem /><SkeletonListItem /><SkeletonListItem /></>
            ) : bookings.length === 0 ? (
              <EmptyState icon="calendar-outline" title={t('noBookings')} description={t('noBookingsDesc')} style={{ padding: 24 }} />
            ) : (
              bookings.map((b: any) => {
                const statusColor = BOOKING_STATUS_COLOR[b.status] || colors.orange;
                return (
                  <ListItem
                    key={b._id}
                    title={b.equipment_id?.name || t('equipmentFallback')}
                    subtitle={`${b.hirer_name || ''}${b.hirer_phone ? ` · ${b.hirer_phone}` : ''} · ${b.event_date ? new Date(b.event_date).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) : ''} · ${formatKes(b.amount)}`}
                    icon="calendar-outline"
                    iconColor={statusColor}
                    rightElement={
                      <View style={styles.bookingRight}>
                        <View style={[styles.statusBadge, { backgroundColor: `${statusColor}20` }]}>
                          <Text style={[styles.statusText, { color: statusColor }]}>{String(b.status || '').replace(/_/g, ' ')}</Text>
                        </View>
                        {canManage && !['returned', 'cancelled'].includes(b.status) && (
                          <Pressable onPress={() => markReturned(String(b._id))}>
                            <Text style={styles.returnLink}>{t('markReturned')}</Text>
                          </Pressable>
                        )}
                      </View>
                    }
                  />
                );
              })
            )}
          </Card>
        )}

        {(equipmentQuery.isError || bookingsQuery.isError) && (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorTitle}>{t('equipmentLoadError')}</Text>
          </Card>
        )}
      </ScrollView>

      {/* Add equipment modal */}
      <Modal visible={assetModal} transparent animationType="slide" onRequestClose={() => setAssetModal(false)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('addEquipment')}</Text>
            <TextInput style={styles.input} placeholder={t('equipNamePh')} placeholderTextColor={colors.muted} value={assetForm.name} onChangeText={(v) => setAssetForm({ ...assetForm, name: v })} maxLength={120} />
            <View style={styles.row2}>
              <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('equipQtyPh')} placeholderTextColor={colors.muted} value={assetForm.quantity} onChangeText={(v) => setAssetForm({ ...assetForm, quantity: v })} keyboardType="number-pad" />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('equipRatePh')} placeholderTextColor={colors.muted} value={assetForm.daily_rate} onChangeText={(v) => setAssetForm({ ...assetForm, daily_rate: v })} keyboardType="decimal-pad" />
            </View>
            <View style={styles.row2}>
              <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('equipDepositPh')} placeholderTextColor={colors.muted} value={assetForm.deposit_amount} onChangeText={(v) => setAssetForm({ ...assetForm, deposit_amount: v })} keyboardType="decimal-pad" />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('equipDescPh')} placeholderTextColor={colors.muted} value={assetForm.description} onChangeText={(v) => setAssetForm({ ...assetForm, description: v })} maxLength={300} />
            </View>
            <PrimaryButton title={busy ? t('submitting') : t('saveEquipment')} onPress={submitAsset} disabled={!assetValid || busy} loading={busy} />
            <Pressable onPress={() => setAssetModal(false)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Record hire modal */}
      <Modal visible={bookingModal} transparent animationType="slide" onRequestClose={() => setBookingModal(false)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('recordHire')}</Text>
            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalLabel}>{t('chooseEquipment')}</Text>
              <View style={styles.chipWrap}>
                {assets.map((a: any) => (
                  <Pressable
                    key={a._id}
                    style={[styles.chip, bookingForm.equipment_id === String(a._id) && styles.chipActive]}
                    onPress={() => setBookingForm({ ...bookingForm, equipment_id: String(a._id) })}
                  >
                    <Text style={[styles.chipText, bookingForm.equipment_id === String(a._id) && styles.chipTextActive]}>
                      {a.name} ({a.available_quantity ?? a.quantity})
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.row2}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('hirerNamePh')} placeholderTextColor={colors.muted} value={bookingForm.hirer} onChangeText={(v) => setBookingForm({ ...bookingForm, hirer: v })} maxLength={150} />
                <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('hirerPhonePh')} placeholderTextColor={colors.muted} value={bookingForm.phone} onChangeText={(v) => setBookingForm({ ...bookingForm, phone: v })} keyboardType="phone-pad" maxLength={20} />
              </View>
              <View style={styles.row2}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('eventDatePh')} placeholderTextColor={colors.muted} value={bookingForm.eventDate} onChangeText={(v) => setBookingForm({ ...bookingForm, eventDate: v })} maxLength={10} />
                <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('hireDaysPh')} placeholderTextColor={colors.muted} value={bookingForm.days} onChangeText={(v) => setBookingForm({ ...bookingForm, days: v })} keyboardType="number-pad" />
              </View>
              <TextInput style={styles.input} placeholder={t('hireAmountPh')} placeholderTextColor={colors.muted} value={bookingForm.amount} onChangeText={(v) => setBookingForm({ ...bookingForm, amount: v })} keyboardType="decimal-pad" />

              <Text style={styles.modalLabel}>{t('paymentMethodLabel')}</Text>
              <View style={styles.chipWrap}>
                {PAY_METHODS.map((m) => (
                  <Pressable
                    key={m.value}
                    style={[styles.chip, bookingForm.payment_method === m.value && styles.chipActive]}
                    onPress={() => setBookingForm({ ...bookingForm, payment_method: m.value })}
                  >
                    <Text style={[styles.chipText, bookingForm.payment_method === m.value && styles.chipTextActive]}>
                      {t(m.labelKey)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput style={styles.input} placeholder={t('paymentRefPh')} placeholderTextColor={colors.muted} value={bookingForm.payment_reference} onChangeText={(v) => setBookingForm({ ...bookingForm, payment_reference: v })} maxLength={100} />
            </ScrollView>
            <PrimaryButton title={busy ? t('submitting') : t('saveBooking')} onPress={submitBooking} disabled={!bookingValid || busy} loading={busy} />
            <Pressable onPress={() => setBookingModal(false)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: c.mint,
    borderWidth: 1,
    borderColor: c.line,
  },
  actionChipText: { fontSize: 13, fontWeight: '800', color: c.green },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  statCard: { flex: 1, alignItems: 'center', paddingVertical: 12, gap: 2 },
  statValue: { fontSize: 16, fontWeight: '800', color: c.ink },
  statLabel: { fontSize: 10, fontWeight: '700', color: c.muted, textTransform: 'uppercase' },
  filterTabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 100,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: 'center',
  },
  filterTabActive: { backgroundColor: c.green, borderColor: c.green },
  filterTabText: { color: c.muted, fontSize: 12, fontWeight: '700' },
  filterTabTextActive: { color: c.white },
  content: { gap: 16, paddingHorizontal: 16, paddingBottom: 24 },
  list: { overflow: 'hidden' },
  qtyText: { fontSize: 12, fontWeight: '800', color: c.muted },
  bookingRight: { alignItems: 'flex-end', gap: 4 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  returnLink: { fontSize: 11, fontWeight: '800', color: c.green },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  errorTitle: { color: c.red, fontSize: 14, fontWeight: '700' },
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
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalLabel: { fontSize: 13, fontWeight: '600', color: c.muted, marginTop: 4 },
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
  row2: { flexDirection: 'row', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 13, fontWeight: '700', color: c.muted },
  chipTextActive: { color: c.white },
}));
