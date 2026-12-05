import React, { useState } from 'react';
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
import { Card, colors, Field, Label, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useBusinessExtrasActions, useStaff } from '../../src/features/business/hooks';
import { appAlert, toastApi } from '../../src/components/DialogHost';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

const ROLES = ['manager', 'cashier', 'inventory', 'accountant'] as const;

function staffName(s: any): string {
  const u = s?.user_id;
  if (u && typeof u === 'object') return u.name || u.email || u.phone || '';
  return s?.name || s?.email || '';
}

export default function StaffScreen() {
  const { t } = useI18n();
  const { data, isLoading, isRefetching, refetch, isError } = useStaff();
  const actions = useBusinessExtrasActions();
  const [modalOpen, setModalOpen] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [isEmail, setIsEmail] = useState(true);
  const [role, setRole] = useState<(typeof ROLES)[number]>('cashier');

  const staff = Array.isArray(data) ? data : [];

  const submit = async () => {
    const value = identifier.trim();
    if (!value) return appAlert(t('staffIdentifierRequired'), t('staffIdentifierRequiredSub'));
    try {
      await actions.appointStaff.mutateAsync({
        [isEmail ? 'email' : 'phone']: value,
        role,
      });
      toastApi.success(t('staffAppointed'));
      setModalOpen(false);
      setIdentifier('');
    } catch (e: any) {
      appAlert(t('staffFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  const revoke = (s: any) => {
    appAlert(t('staffRevokeTitle'), staffName(s), [
      { text: t('cancelLabel'), style: 'cancel' },
      {
        text: t('revokeLabel'),
        style: 'destructive',
        onPress: () =>
          void actions.revokeStaff
            .mutateAsync(String(s._id))
            .then(() => toastApi.success(t('staffRevoked')))
            .catch((e: any) => appAlert(t('staffFailed'), e?.response?.data?.message || e?.message || t('tryAgain'))),
      },
    ]);
  };

  return (
    <Screen>
      <ScreenHeader title={t('staffTitle')} subtitle={t('staffSub')} />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.green} />}
      >
        {isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : isError ? (
          <EmptyState icon="lock-closed-outline" title={t('staffOwnerOnly')} description={t('staffOwnerOnlyDesc')} />
        ) : staff.length === 0 ? (
          <EmptyState icon="people-outline" title={t('staffEmpty')} description={t('staffEmptyDesc')} />
        ) : (
          staff.map((s: any) => {
            const u = s?.user_id;
            const contact = u && typeof u === 'object' ? u.email || u.phone || '' : '';
            const perms = Array.isArray(s?.permissions) ? s.permissions : [];
            return (
              <Card key={s._id} style={styles.rowCard}>
                <View style={styles.iconWrap}>
                  <Ionicons name="person" size={18} color={colors.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{staffName(s)}</Text>
                  <Text style={styles.rowSub}>
                    {[String(s?.role || '').replace(/_/g, ' '), contact].filter(Boolean).join(' · ')}
                  </Text>
                  {perms.length > 0 && perms[0] !== '*' && (
                    <Text style={styles.perms} numberOfLines={1}>{perms.join(', ')}</Text>
                  )}
                </View>
                <Pressable onPress={() => revoke(s)} hitSlop={8} accessibilityRole="button">
                  <Ionicons name="remove-circle-outline" size={20} color={colors.red} />
                </Pressable>
              </Card>
            );
          })
        )}

        <Pressable style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.9 }]} onPress={() => setModalOpen(true)} accessibilityRole="button">
          <Ionicons name="person-add-outline" size={18} color="#fff" />
          <Text style={styles.addBtnText}>{t('staffAppoint')}</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{t('staffAppoint')}</Text>
                  <Text style={styles.modalSub}>{t('staffAppointSub')}</Text>
                </View>
                <Pressable onPress={() => setModalOpen(false)} hitSlop={10} accessibilityRole="button">
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
                <View style={styles.toggleRow}>
                  {(['email', 'phone'] as const).map((k) => (
                    <Pressable
                      key={k}
                      style={[styles.toggleChip, (k === 'email') === isEmail && styles.toggleChipActive]}
                      onPress={() => setIsEmail(k === 'email')}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.toggleChipText, (k === 'email') === isEmail && styles.toggleChipTextActive]}>
                        {k === 'email' ? t('emailLabel') : t('phoneLabel')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Field
                  label={isEmail ? t('emailLabel') : t('phoneLabel')}
                  value={identifier}
                  onChangeText={setIdentifier}
                  placeholder={isEmail ? 'worker@email.com' : '07XX XXX XXX'}
                  keyboardType={isEmail ? 'email-address' : 'phone-pad'}
                  autoCapitalize="none"
                />
                <View>
                  <Label>{t('roleLabel')}</Label>
                  <View style={styles.roleWrap}>
                    {ROLES.map((r) => (
                      <Pressable
                        key={r}
                        style={[styles.roleChip, role === r && styles.roleChipActive]}
                        onPress={() => setRole(r)}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.roleChipText, role === r && styles.roleChipTextActive]}>{t(`staffRole_${r}` as any)}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </ScrollView>
              <PrimaryButton title={t('staffAppoint')} onPress={() => void submit()} loading={actions.appointStaff.isPending} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  iconWrap: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  perms: { fontSize: 10, color: c.muted, marginTop: 3 },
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
  toggleRow: { flexDirection: 'row', gap: 8 },
  toggleChip: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  toggleChipActive: { borderColor: c.green, backgroundColor: c.mint },
  toggleChipText: { fontSize: 13, fontWeight: '700', color: c.ink },
  toggleChipTextActive: { color: c.green },
  roleWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  roleChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  roleChipActive: { borderColor: c.green, backgroundColor: c.mint },
  roleChipText: { fontSize: 12, fontWeight: '700', color: c.ink },
  roleChipTextActive: { color: c.green },
}));
