import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import {
  useConfirmPersonalDraft, useDismissPersonalDraft, usePersonalDrafts,
} from '../../src/features/personal/hooks';
import type { PersonalEntryDraft } from '../../src/features/personal/types';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

function sourceLabel(d: PersonalEntryDraft) {
  if (d.importSource === 'mpesa_sms' || d.importSource === 'share_target') return 'M-Pesa SMS';
  if (d.importSource === 'ussd') return 'USSD';
  return 'Imported';
}

export default function PersonalReviewScreen() {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();
  const draftsQ = usePersonalDrafts('pending');
  const confirmDraft = useConfirmPersonalDraft();
  const dismissDraft = useDismissPersonalDraft();
  const [amountFor, setAmountFor] = useState<string | null>(null);
  const [amountValue, setAmountValue] = useState('');

  const drafts = draftsQ.data?.drafts || [];

  const confirm = async (d: PersonalEntryDraft) => {
    const overrides: Record<string, any> = {};
    if (d.unparsed || !d.amount) {
      const amt = Number(amountValue);
      if (!Number.isFinite(amt) || amt <= 0) {
        toastApi.error('Enter an amount first');
        return;
      }
      overrides.amount = amt;
    }
    try {
      await confirmDraft.mutateAsync({ draftId: d._id, overrides });
      toastApi.success('Recorded');
      setAmountFor(null);
      setAmountValue('');
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || 'Could not confirm');
    }
  };

  const dismiss = async (d: PersonalEntryDraft) => {
    const ok = await appConfirm('Dismiss import', 'Remove this from your review list?');
    if (!ok) return;
    dismissDraft.mutate(d._id);
  };

  return (
    <Screen>
      <PersonalSpaceHeader title="Review imports" subtitle="Confirm records before they count" showBack backFallback="/personal/money" />
      <FlatList
        data={drafts}
        keyExtractor={(d) => d._id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="checkmark-done-circle-outline" size={36} color={appColors.muted} />
            <Text style={styles.emptyTitle}>All caught up</Text>
            <Text style={styles.muted}>Imported records land here for review. Nothing counts until you confirm it.</Text>
          </View>
        }
        renderItem={({ item: d }) => (
          <Card style={styles.card}>
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  {d.unparsed ? 'Unrecognised message' : `${d.entryType === 'income' ? 'Money in' : 'Money out'} · ${d.category.replace(/_/g, ' ')}`}
                </Text>
                <Text style={styles.sub}>
                  {sourceLabel(d)}
                  {d.counterparty ? ` · ${d.counterparty}` : ''}
                  {d.reference ? ` · ${d.reference}` : ''}
                </Text>
                <Text style={styles.sub}>{new Date(d.occurredAt).toLocaleDateString()}</Text>
              </View>
              {!d.unparsed && d.amount > 0 && (
                <Text style={[styles.amount, { color: d.entryType === 'income' ? colors.positive : colors.red }]}>
                  {d.entryType === 'income' ? '+' : '−'}{fmt(d.amount, d.currency)}
                </Text>
              )}
            </View>

            {(d.unparsed || !d.amount) && amountFor !== d._id && (
              <Pressable onPress={() => { setAmountFor(d._id); setAmountValue(''); }} style={styles.amountBtn}>
                <Text style={styles.amountBtnText}>Enter amount to confirm</Text>
              </Pressable>
            )}
            {amountFor === d._id && (
              <View style={styles.amountRow}>
                <TextInput
                  style={styles.amountInput}
                  placeholder="Amount (KES)"
                  keyboardType="decimal-pad"
                  value={amountValue}
                  onChangeText={setAmountValue}
                  autoFocus
                />
                <Pressable onPress={() => confirm(d)} style={styles.confirmBtn}>
                  <Text style={styles.confirmBtnText}>Save</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.actions}>
              {amountFor !== d._id && (
                <Pressable onPress={() => confirm(d)} disabled={confirmDraft.isPending} style={styles.confirmBtn}>
                  <Ionicons name="checkmark" size={16} color="#fff" />
                  <Text style={styles.confirmBtnText}>{confirmDraft.isPending ? '…' : 'Confirm'}</Text>
                </Pressable>
              )}
              <Pressable onPress={() => dismiss(d)} style={styles.dismissBtn}>
                <Ionicons name="close" size={16} color={appColors.muted} />
                <Text style={styles.dismissText}>Dismiss</Text>
              </Pressable>
            </View>
          </Card>
        )}
      />
      <Pressable onPress={() => router.replace('/personal/money' as any)} style={styles.backLink}>
        <Ionicons name="arrow-back" size={16} color={appColors.green} />
        <Text style={styles.backText}>Back to Money</Text>
      </Pressable>
    </Screen>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  list: { padding: 16, gap: 12, paddingBottom: 40 },
  empty: { alignItems: 'center', paddingTop: 80, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: c.ink },
  muted: { color: c.muted, fontSize: 13, textAlign: 'center', paddingHorizontal: 32 },
  card: { padding: 14, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 14, fontWeight: '800', color: c.ink },
  sub: { fontSize: 11, color: c.muted, marginTop: 3, textTransform: 'capitalize' },
  amount: { fontSize: 16, fontWeight: '900' },
  amountBtn: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: c.mint },
  amountBtnText: { fontSize: 12, fontWeight: '800', color: c.green },
  amountRow: { flexDirection: 'row', gap: 8 },
  amountInput: {
    flex: 1, borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 9, color: c.ink, backgroundColor: c.paper, fontSize: 14,
  },
  actions: { flexDirection: 'row', gap: 10 },
  confirmBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.green, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9,
  },
  confirmBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  dismissBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 9 },
  dismissText: { color: c.muted, fontWeight: '700', fontSize: 13 },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 12 },
  backText: { color: colors.green, fontWeight: '700', fontSize: 13 },
});
