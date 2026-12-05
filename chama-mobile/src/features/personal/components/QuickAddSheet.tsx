import React, { useEffect, useState } from 'react';
import {
  Animated, Dimensions, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors, useThemedStyles } from '../../../components/ui';
import { ThemeTokens } from '../../../theme/tokens';
import { ENTRY_CATEGORIES, SOURCES, prettyCategory } from '../categories';
import { useCreatePersonalEntry } from '../hooks';
import type { EntrySource, PersonalEntryType } from '../types';
import { toastApi as appToast } from '../../../components/DialogHost';

const { height } = Dimensions.get('window');

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Amount-first quick entry — the whole point is sub-5-second logging.
 * Type amount → tap type → tap category chip → save. Source defaults to
 * cash (changeable), date defaults to today.
 */
export default function QuickAddSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const createEntry = useCreatePersonalEntry();
  const [slide] = useState(() => new Animated.Value(0));

  const [entryType, setEntryType] = useState<PersonalEntryType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('food');
  const [source, setSource] = useState<EntrySource>('cash');
  const [note, setNote] = useState('');
  const [occurredAt, setOccurredAt] = useState(todayIso());

  useEffect(() => {
    if (visible) {
      Animated.spring(slide, { toValue: 1, useNativeDriver: true, damping: 22, stiffness: 220 }).start();
    } else {
      slide.setValue(0);
    }
  }, [visible, slide]);

  const switchType = (t: PersonalEntryType) => {
    setEntryType(t);
    // Keep the selected category valid for the new type.
    const list = ENTRY_CATEGORIES[t];
    if (!list.includes(category)) setCategory(list[0]);
  };

  const reset = () => {
    setAmount(''); setNote(''); setOccurredAt(todayIso());
    setEntryType('expense'); setCategory('food'); setSource('cash');
  };

  const save = async () => {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      appToast.error('Enter a valid amount');
      return;
    }
    try {
      await createEntry.mutateAsync({
        entryType,
        category,
        amount: amt,
        source,
        occurredAt: new Date(occurredAt).toISOString(),
        note: note.trim() || undefined,
      });
      appToast.success(entryType === 'income' ? 'Income recorded' : 'Expense recorded');
      reset();
      onClose();
    } catch {
      appToast.error('Could not save — try again');
    }
  };

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });
  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY }], paddingBottom: 20 + insets.bottom }]}>
        <View style={styles.handle} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Type toggle */}
            <View style={styles.typeRow}>
              {(['expense', 'income'] as const).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => switchType(t)}
                  style={[styles.typeBtn, entryType === t && (t === 'income' ? styles.typeIncome : styles.typeExpense)]}
                >
                  <Ionicons name={t === 'income' ? 'arrow-down-circle' : 'arrow-up-circle'} size={16} color={entryType === t ? '#fff' : colors.muted} />
                  <Text style={[styles.typeText, entryType === t && styles.typeTextActive]}>
                    {t === 'income' ? 'Money in' : 'Money out'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Amount — the hero field */}
            <Text style={styles.amountLabel}>{entryType === 'income' ? 'Amount received' : 'Amount spent'}</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
              autoFocus
            />

            {/* Category chips */}
            <Text style={styles.sectionLabel}>Category</Text>
            <View style={styles.chipWrap}>
              {ENTRY_CATEGORIES[entryType].map((c) => (
                <Pressable key={c} onPress={() => setCategory(c)} style={[styles.chip, category === c && styles.chipActive]}>
                  <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{prettyCategory(c)}</Text>
                </Pressable>
              ))}
            </View>

            {/* Source chips */}
            <Text style={styles.sectionLabel}>Paid with</Text>
            <View style={styles.chipWrap}>
              {SOURCES.map((s) => (
                <Pressable key={s} onPress={() => setSource(s)} style={[styles.chip, source === s && styles.chipActive]}>
                  <Text style={[styles.chipText, source === s && styles.chipTextActive]}>{s}</Text>
                </Pressable>
              ))}
            </View>

            {/* Note + date */}
            <TextInput
              style={styles.input}
              placeholder="Note (optional)"
              value={note}
              onChangeText={setNote}
            />
            <TextInput
              style={styles.input}
              placeholder="Date (YYYY-MM-DD)"
              value={occurredAt}
              onChangeText={setOccurredAt}
              autoCapitalize="none"
              keyboardType="numbers-and-punctuation"
            />

            <Pressable
              style={[styles.saveBtn, createEntry.isPending && { opacity: 0.6 }]}
              onPress={save}
              disabled={createEntry.isPending}
            >
              <Text style={styles.saveText}>{createEntry.isPending ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.42)' },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10, maxHeight: '88%',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginBottom: 12 },
  typeRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  typeBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, borderRadius: 12, backgroundColor: c.mint,
  },
  typeExpense: { backgroundColor: c.red },
  typeIncome: { backgroundColor: c.positive },
  typeText: { fontSize: 14, fontWeight: '800', color: c.muted },
  typeTextActive: { color: '#fff' },
  amountLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  amountInput: {
    fontSize: 40, fontWeight: '900', color: c.ink, paddingVertical: 8,
    borderBottomWidth: 2, borderBottomColor: c.line, marginBottom: 16,
  },
  sectionLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, backgroundColor: c.mint },
  chipActive: { backgroundColor: c.green },
  chipText: { fontSize: 12, fontWeight: '700', color: c.muted },
  chipTextActive: { color: '#fff' },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12,
    paddingVertical: 10, color: c.ink, backgroundColor: c.paper, fontSize: 14, marginBottom: 10,
  },
  saveBtn: {
    backgroundColor: c.green, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 4, marginBottom: 8,
  },
  saveText: { color: '#fff', fontSize: 15, fontWeight: '900' },
});
