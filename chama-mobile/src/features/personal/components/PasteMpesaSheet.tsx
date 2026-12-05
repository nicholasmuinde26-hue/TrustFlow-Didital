import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors, useThemedStyles } from '../../../components/ui';
import { ThemeTokens } from '../../../theme/tokens';
import { parseMpesaSms, directionToEntryType } from '../../../../../shared/mpesaSmsParser.js';
import { useImportPersonalDrafts } from '../hooks';
import { toastApi } from '../../../components/DialogHost';
import type { ImportDraftItem } from '../types';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

type Parsed = NonNullable<ReturnType<typeof parseMpesaSms>>;

/**
 * "Paste M-Pesa message" — parses the SMS ON DEVICE with the shared parser
 * and sends only the extracted fields to the backend. The raw SMS body never
 * leaves the phone.
 */
export default function PasteMpesaSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const importDrafts = useImportPersonalDrafts();

  const [sms, setSms] = useState('');
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [parseFailed, setParseFailed] = useState(false);

  const reset = () => { setSms(''); setParsed(null); setParseFailed(false); };

  const doParse = () => {
    const result = parseMpesaSms(sms);
    setParsed(result);
    setParseFailed(!result);
  };

  const submit = async () => {
    if (!parsed) return;
    const item: ImportDraftItem = {
      reference: parsed.code || undefined,
      entryType: directionToEntryType(parsed.direction!) as 'income' | 'expense',
      amount: parsed.amount ?? undefined,
      occurredAt: parsed.date
        ? new Date(`${parsed.date}T${parsed.time || '12:00'}:00`).toISOString()
        : undefined,
      counterparty: parsed.counterparty || undefined,
      note: parsed.code ? `M-Pesa ${parsed.code}` : 'M-Pesa import',
      source: 'mpesa',
      importSource: 'mpesa_sms',
    };
    try {
      const res = await importDrafts.mutateAsync([item]);
      if (res.created.length > 0) {
        toastApi.success('Added to review — confirm it in your imports');
      } else {
        toastApi.info('Already imported or recorded');
      }
      reset();
      onClose();
    } catch {
      toastApi.error('Import failed — try again');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { reset(); onClose(); }}>
      <Pressable style={styles.backdrop} onPress={() => { reset(); onClose(); }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap}>
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <View style={styles.handle} />
          <View style={styles.headRow}>
            <Text style={styles.title}>Paste M-Pesa message</Text>
            <Pressable onPress={() => { reset(); onClose(); }} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <Text style={styles.hint}>
            Copy the SMS from your messages app and paste it here. It&apos;s read on this phone — only the details are sent.
          </Text>

          <TextInput
            style={styles.smsInput}
            placeholder="Paste the full M-Pesa SMS here…"
            placeholderTextColor={colors.muted}
            multiline
            value={sms}
            onChangeText={(v) => { setSms(v); setParsed(null); setParseFailed(false); }}
          />

          {!parsed && !parseFailed && (
            <Pressable style={styles.primaryBtn} onPress={doParse} disabled={sms.trim().length < 10}>
              <Text style={styles.primaryBtnText}>Read message</Text>
            </Pressable>
          )}

          {parseFailed && (
            <View style={styles.failCard}>
              <Ionicons name="help-circle-outline" size={18} color={colors.muted} />
              <Text style={styles.failText}>Couldn&apos;t read this message. Add it manually instead.</Text>
            </View>
          )}

          {parsed && (
            <View style={styles.previewCard}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Type</Text>
                <Text style={styles.previewValue}>{parsed.direction}</Text>
              </View>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Amount</Text>
                <Text style={[styles.previewValue, { fontSize: 20 }]}>{fmt(parsed.amount)}</Text>
              </View>
              {parsed.counterparty ? (
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>With</Text>
                  <Text style={styles.previewValue}>{parsed.counterparty}</Text>
                </View>
              ) : null}
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Date</Text>
                <Text style={styles.previewValue}>{parsed.date || 'today'}{parsed.time ? ` ${parsed.time}` : ''}</Text>
              </View>
              {parsed.code ? (
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>Code</Text>
                  <Text style={styles.previewValue}>{parsed.code}</Text>
                </View>
              ) : null}
              <Pressable style={[styles.primaryBtn, { marginTop: 12 }]} onPress={submit} disabled={importDrafts.isPending}>
                <Text style={styles.primaryBtnText}>{importDrafts.isPending ? 'Importing…' : 'Import to review'}</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={() => setParsed(null)}>
                <Text style={styles.secondaryBtnText}>Try again</Text>
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.42)' },
  wrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10, maxHeight: '85%',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginBottom: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  title: { fontSize: 17, fontWeight: '900', color: c.ink },
  hint: { fontSize: 12, color: c.muted, marginBottom: 12 },
  smsInput: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 12,
    minHeight: 110, textAlignVertical: 'top', color: c.ink,
    backgroundColor: c.paper, fontSize: 13, marginBottom: 12,
  },
  primaryBtn: { backgroundColor: c.green, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  secondaryBtn: { alignItems: 'center', paddingVertical: 10 },
  secondaryBtnText: { color: c.muted, fontSize: 13, fontWeight: '700' },
  failCard: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: c.mint, borderRadius: 12, padding: 12,
  },
  failText: { fontSize: 13, color: c.muted, flex: 1 },
  previewCard: { backgroundColor: c.paper, borderRadius: 14, padding: 14, gap: 8, marginTop: 4 },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewLabel: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase' },
  previewValue: { fontSize: 14, fontWeight: '800', color: c.ink, textTransform: 'capitalize', maxWidth: '65%' },
});
