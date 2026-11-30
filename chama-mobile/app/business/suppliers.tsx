import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useBusinessSuppliers, useCreateSupplier } from '../../src/features/business/hooks';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function BusinessSuppliersScreen() {
  const { t } = useI18n();
  const query = useBusinessSuppliers();
  const create = useCreateSupplier();
  const [addOpen, setAddOpen] = useState(false);
  const [search, setSearch] = useState('');

  const suppliers = useMemo(() => query.data || [], [query.data]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) =>
      [s.name, s.phone, s.contact_person].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    );
  }, [suppliers, search]);

  const totalPaid = suppliers.reduce((sum, s) => sum + Number(s.total_paid_out || 0), 0);

  return (
    <Screen>
      <ScreenHeader
        title={t('bizSuppliers')}
        subtitle={`${suppliers.length} · ${formatKes(totalPaid)}`}
        rightAction={{ icon: 'add', onPress: () => setAddOpen(true) }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} tintColor={colors.green} />}
      >
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />
          <TextInput style={styles.searchInput} value={search} onChangeText={setSearch} placeholder={t('searchPlaceholder')} placeholderTextColor={colors.muted} />
        </View>

        {query.isLoading ? (
          <LoadingSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState icon="briefcase-outline" title={t('bizNoSuppliers')} description={t('bizNoSuppliersDesc')} />
        ) : (
          <Card style={styles.list}>
            {filtered.map((s, i) => (
              <View key={s._id}>
                {i > 0 && <View style={styles.divider} />}
                <View style={styles.row}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{(s.name || '?').charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{s.name}</Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {[s.contact_person, s.phone].filter(Boolean).join(' · ') || t('bizNoContact')}
                    </Text>
                  </View>
                  <Text style={styles.rowAmount}>{formatKes(s.total_paid_out || 0)}</Text>
                </View>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>

      <AddSupplierModal
        visible={addOpen}
        saving={create.isPending}
        onClose={() => setAddOpen(false)}
        onSubmit={(payload) =>
          create.mutate(payload, {
            onSuccess: () => setAddOpen(false),
            onError: (e: any) => appAlert(t('errSave'), e?.response?.data?.message || e?.message || t('tryAgain')),
          })
        }
      />
    </Screen>
  );
}

function AddSupplierModal({
  visible,
  saving,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: { name: string; phone?: string; email?: string; contact_person?: string }) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const close = () => { setName(''); setContact(''); setPhone(''); setEmail(''); onClose(); };

  const submit = () => {
    if (!name.trim()) {
      appAlert(t('errRequired'), t('bizSupplierNameRequired'));
      return;
    }
    onSubmit({
      name: name.trim(),
      contact_person: contact.trim() || undefined,
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={close} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('bizAddSupplier')}</Text>
            <Pressable onPress={close} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <View style={styles.sheetBody}>
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizSupplierName')}</Text>
              <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t('bizSupplierNamePh')} placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizContactPerson')}</Text>
              <TextInput style={styles.input} value={contact} onChangeText={setContact} placeholder={t('bizContactPersonPh')} placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizPhone')}</Text>
              <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="07XX XXX XXX" placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizEmail')}</Text>
              <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="name@email.com" placeholderTextColor={colors.muted} />
            </View>
          </View>
          <View style={styles.sheetFooter}>
            <PrimaryButton title={t('bizSaveSupplier')} onPress={submit} loading={saving} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.white, borderRadius: 16, borderWidth: 1, borderColor: c.line,
    paddingHorizontal: 14, minHeight: 46,
  },
  searchInput: { flex: 1, color: c.ink, fontSize: 15, paddingVertical: 10 },
  list: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: 16 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 16, fontWeight: '800', color: c.green },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  rowMeta: { fontSize: 12, color: c.muted, marginTop: 2 },
  rowAmount: { fontSize: 13, fontWeight: '800', color: c.ink },
  modalWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: Platform.OS === 'ios' ? 24 : 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: c.ink },
  sheetBody: { padding: 16, gap: 14 },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: c.paper, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.ink, borderWidth: 1, borderColor: c.line },
  sheetFooter: { paddingHorizontal: 16, paddingTop: 8 },
}));
