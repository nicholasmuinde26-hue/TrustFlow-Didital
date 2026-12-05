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
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import EmptyState from '../../src/components/EmptyState';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import { Card, colors, Field, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useBusinessExtrasActions, useRentalInquiries, useRentalListings } from '../../src/features/business/hooks';
import { appAlert, toastApi } from '../../src/components/DialogHost';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

const INQUIRY_STATUSES = ['new', 'contacted', 'viewing_scheduled', 'converted', 'declined'] as const;

function listingTitle(l: any): string {
  return l?.title || l?.name || l?.property_name || 'Listing';
}

export default function RentalsScreen() {
  const { t } = useI18n();
  const listingsQuery = useRentalListings();
  const inquiriesQuery = useRentalInquiries();
  const actions = useBusinessExtrasActions();
  const [tab, setTab] = useState<'listings' | 'inquiries'>('listings');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', price: '', location: '' });

  const listings = useMemo(() => (Array.isArray(listingsQuery.data) ? listingsQuery.data : []), [listingsQuery.data]);
  const inquiries = useMemo(() => (Array.isArray(inquiriesQuery.data) ? inquiriesQuery.data : []), [inquiriesQuery.data]);
  const loading = tab === 'listings' ? listingsQuery.isLoading : inquiriesQuery.isLoading;
  const refetching = tab === 'listings' ? listingsQuery.isRefetching : inquiriesQuery.isRefetching;
  const refetch = tab === 'listings' ? listingsQuery.refetch : inquiriesQuery.refetch;
  const isError = tab === 'listings' ? listingsQuery.isError : inquiriesQuery.isError;

  const submitListing = async () => {
    if (!form.title.trim()) return appAlert(t('rentalTitleRequired'), t('rentalTitleRequiredSub'));
    try {
      await actions.createListing.mutateAsync({
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        price: form.price ? Number(form.price) : undefined,
        location: form.location.trim() || undefined,
      });
      toastApi.success(t('rentalCreated'));
      setModalOpen(false);
      setForm({ title: '', description: '', price: '', location: '' });
    } catch (e: any) {
      appAlert(t('rentalFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('rentalsTitle')} subtitle={t('rentalsSub')} />

      <View style={styles.tabRow}>
        {(['listings', 'inquiries'] as const).map((k) => (
          <Pressable
            key={k}
            style={[styles.tabChip, tab === k && styles.tabChipActive]}
            onPress={() => setTab(k)}
            accessibilityRole="button"
          >
            <Text style={[styles.tabChipText, tab === k && styles.tabChipTextActive]}>
              {k === 'listings' ? `${t('rentalListings')} (${listings.length})` : `${t('rentalInquiries')} (${inquiries.length})`}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refetching} onRefresh={() => void refetch()} tintColor={colors.green} />}
      >
        {loading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void refetch()} />
        ) : tab === 'listings' ? (
          listings.length === 0 ? (
            <EmptyState icon="home-outline" title={t('rentalEmpty')} description={t('rentalEmptyDesc')} />
          ) : (
            listings.map((l: any) => {
              const status = String(l.status || 'active');
              return (
                <Card key={l._id} style={styles.card}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{listingTitle(l)}</Text>
                    <Text style={styles.cardSub}>
                      {[l.location, l.price ? formatKes(Number(l.price)) : ''].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <View style={[styles.statusChip, { backgroundColor: status === 'active' ? '#E7F6EC' : '#F1F5F9' }]}>
                    <Text style={[styles.statusText, { color: status === 'active' ? '#15803D' : '#64748B' }]}>{status}</Text>
                  </View>
                  <View style={styles.actionRow}>
                    {status === 'active' && (
                      <MiniAction label={t('pauseLabel')} onPress={() => void actions.setListingStatus.mutateAsync({ listingId: String(l._id), status: 'paused' })} />
                    )}
                    {status === 'paused' && (
                      <MiniAction label={t('resumeLabel')} onPress={() => void actions.setListingStatus.mutateAsync({ listingId: String(l._id), status: 'active' })} />
                    )}
                    <MiniAction label={t('deleteLabel')} danger onPress={() =>
                      appAlert(t('rentalDeleteTitle'), listingTitle(l), [
                        { text: t('cancelLabel'), style: 'cancel' },
                        { text: t('deleteLabel'), style: 'destructive', onPress: () => void actions.deleteListing.mutateAsync(String(l._id)) },
                      ])
                    } />
                  </View>
                </Card>
              );
            })
          )
        ) : inquiries.length === 0 ? (
          <EmptyState icon="mail-outline" title={t('inquiryEmpty')} description={t('inquiryEmptyDesc')} />
        ) : (
          inquiries.map((inq: any) => {
            const status = String(inq.status || 'new');
            const listing = inq.listing_id;
            const listingName = listing && typeof listing === 'object' ? listingTitle(listing) : '';
            const inquirer = inq.inquirer_name || inq.name || inq.customer_name || inq.email || inq.phone || '';
            return (
              <Card key={inq._id} style={styles.card}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{inquirer || t('inquiryFallback')}</Text>
                  <Text style={styles.cardSub}>
                    {[listingName, inq.message ? String(inq.message).slice(0, 60) : ''].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={styles.inquiryActions}>
                  {INQUIRY_STATUSES.filter((s) => s !== status).slice(0, 3).map((s) => (
                    <Pressable
                      key={s}
                      style={styles.inquiryChip}
                      onPress={() =>
                        void actions.setInquiryStatus
                          .mutateAsync({ inquiryId: String(inq._id), status: s })
                          .then(() => toastApi.success(t('inquiryUpdated')))
                          .catch((e: any) => appAlert(t('rentalFailed'), e?.response?.data?.message || e?.message || t('tryAgain')))
                      }
                      accessibilityRole="button"
                    >
                      <Text style={styles.inquiryChipText}>{s.replace(/_/g, ' ')}</Text>
                    </Pressable>
                  ))}
                </View>
              </Card>
            );
          })
        )}

        {tab === 'listings' && (
          <Pressable style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.9 }]} onPress={() => setModalOpen(true)} accessibilityRole="button">
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.addBtnText}>{t('rentalNew')}</Text>
          </Pressable>
        )}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{t('rentalNew')}</Text>
                  <Text style={styles.modalSub}>{t('rentalNewSub')}</Text>
                </View>
                <Pressable onPress={() => setModalOpen(false)} hitSlop={10} accessibilityRole="button">
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
                <Field label={t('rentalTitleLabel')} value={form.title} onChangeText={(v) => setForm((f) => ({ ...f, title: v }))} placeholder={t('rentalTitlePh')} />
                <Field label={t('locationLabel')} value={form.location} onChangeText={(v) => setForm((f) => ({ ...f, location: v }))} placeholder={t('locationPh')} />
                <Field label={t('priceLabel')} value={form.price} onChangeText={(v) => setForm((f) => ({ ...f, price: v }))} placeholder="15000" keyboardType="numeric" />
                <Field label={t('descriptionLabel')} value={form.description} onChangeText={(v) => setForm((f) => ({ ...f, description: v }))} placeholder={t('descriptionPh')} multiline />
              </ScrollView>
              <PrimaryButton title={t('rentalCreateBtn')} onPress={() => void submitListing()} loading={actions.createListing.isPending} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

function MiniAction({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable style={({ pressed }) => [styles.miniBtn, danger && { borderColor: '#FCA5A5' }, pressed && { opacity: 0.8 }]} onPress={onPress} accessibilityRole="button">
      <Text style={[styles.miniBtnText, danger && { color: colors.red }]}>{label}</Text>
    </Pressable>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  tabRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  tabChip: {
    flex: 1, paddingVertical: 10, borderRadius: 100, alignItems: 'center',
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  tabChipActive: { borderColor: c.green, backgroundColor: c.mint },
  tabChipText: { fontSize: 13, fontWeight: '700', color: c.ink },
  tabChipTextActive: { color: c.green },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40, gap: 10 },
  card: { padding: 14, gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  cardSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100, alignSelf: 'flex-start' },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  actionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  miniBtn: {
    paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  miniBtnText: { fontSize: 11, fontWeight: '700', color: c.ink },
  inquiryActions: { flexDirection: 'row', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' },
  inquiryChip: {
    paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8,
    backgroundColor: c.mint, borderWidth: 1, borderColor: `${c.green}30`,
  },
  inquiryChipText: { fontSize: 10, fontWeight: '800', color: c.green, textTransform: 'capitalize' },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 14, paddingVertical: 13, marginTop: 6,
  },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 28, maxHeight: '85%', gap: 12,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  modalTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  modalSub: { color: c.muted, fontSize: 12, marginTop: 2 },
}));
