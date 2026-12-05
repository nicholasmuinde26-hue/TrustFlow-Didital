import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import ScreenHeader from '../../../src/components/ScreenHeader';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../../../src/components/ui';
import { pollsApi } from '../../../src/features/polls/api';
import { usePolls } from '../../../src/features/polls/hooks';
import { useWorkspace } from '../../../src/workspace/WorkspaceContext';
import { useI18n } from '../../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../../src/theme/tokens';

const POLL_TYPES = ['single_choice', 'multi_choice', 'yes_no', 'election'];

export default function CreatePollScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const pollsQuery = usePolls();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pollType, setPollType] = useState('single_choice');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [closesAt, setClosesAt] = useState<Date | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [publishNow, setPublishNow] = useState(true);
  const [saving, setSaving] = useState(false);

  const needsOptions = pollType !== 'yes_no';

  const setOption = (i: number, v: string) =>
    setOptions((prev) => prev.map((o, idx) => (idx === i ? v : o)));

  const onPicker = (event: DateTimePickerEvent, selected?: Date) => {
    setShowPicker(Platform.OS === 'ios');
    if (event.type === 'set' && selected) setClosesAt(selected);
  };

  const submit = async () => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      appAlert(t('errTitleRequired'), t('pollTitleRequired'));
      return;
    }
    const opts = options.map((o) => o.trim()).filter(Boolean);
    if (needsOptions && opts.length < 2) {
      appAlert(t('errTitleRequired'), t('pollOptionsRequired'));
      return;
    }
    if (closesAt && closesAt.getTime() <= Date.now()) {
      appAlert(t('errTitleRequired'), t('pollCloseFuture'));
      return;
    }
    setSaving(true);
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await pollsApi.createPoll(workspaceId, {
        title: trimmedTitle,
        description: description.trim() || undefined,
        pollType,
        options: needsOptions ? opts : undefined,
        closesAt: closesAt ? closesAt.toISOString() : undefined,
        publish: publishNow,
      });
      toastApi.success(t('pollCreated'));
      pollsQuery.refetch();
      router.back();
    } catch (e: any) {
      appAlert(t('profErrTitle'), e?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('createPoll')} subtitle={t('createPollSub')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <Field
            label={t('pollQuestion')}
            placeholder={t('pollQuestionPh')}
            value={title}
            onChangeText={setTitle}
            maxLength={200}
          />
          <Field
            label={t('pollDescOptional')}
            placeholder={t('pollDescPh')}
            value={description}
            onChangeText={setDescription}
            multiline
          />
        </Card>

        <Card style={styles.card}>
          <Text style={styles.label}>{t('pollType')}</Text>
          <View style={styles.chipRow}>
            {POLL_TYPES.map((pt) => {
              const active = pollType === pt;
              return (
                <Pressable
                  key={pt}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setPollType(pt)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(`pollType_${pt}`)}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {needsOptions ? (
          <Card style={styles.card}>
            <Text style={styles.label}>{t('pollOptions')}</Text>
            {options.map((opt, i) => (
              <View key={i} style={styles.optionRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder={t('pollOptionPh', { n: i + 1 })}
                  placeholderTextColor={colors.muted}
                  value={opt}
                  onChangeText={(v) => setOption(i, v)}
                  maxLength={120}
                />
                {options.length > 2 ? (
                  <Pressable onPress={() => setOptions((prev) => prev.filter((_, idx) => idx !== i))} hitSlop={8}>
                    <Ionicons name="close-circle" size={22} color={colors.muted} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {options.length < 10 ? (
              <Pressable style={styles.addOption} onPress={() => setOptions((prev) => [...prev, ''])}>
                <Ionicons name="add" size={18} color={colors.green} />
                <Text style={styles.addOptionText}>{t('pollAddOption')}</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        <Card style={styles.card}>
          <Text style={styles.label}>{t('pollClosesAt')}</Text>
          <Pressable style={styles.dateRow} onPress={() => {
            // Seed a sensible default (7 days out) when the picker opens so
            // DateTimePicker always has a concrete value — computed in the
            // event handler, not during render.
            if (!closesAt) setClosesAt(new Date(Date.now() + 7 * 86400000));
            setShowPicker(true);
          }}>
            <Ionicons name="calendar-outline" size={18} color={colors.green} />
            <Text style={styles.dateText}>
              {closesAt ? closesAt.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' }) : t('pollNoDeadline')}
            </Text>
          </Pressable>
          {showPicker ? (
            <DateTimePicker value={closesAt ?? new Date(0)} mode="datetime" onChange={onPicker} />
          ) : null}
        </Card>

        <Card style={styles.card}>
          <Pressable style={styles.toggleRow} onPress={() => setPublishNow((v) => !v)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{t('pollPublishNow')}</Text>
              <Text style={styles.rowSub}>{t('pollPublishNowSub')}</Text>
            </View>
            <View style={[styles.checkbox, publishNow && styles.checkboxOn]}>
              {publishNow ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
            </View>
          </Pressable>
        </Card>

        <PrimaryButton title={saving ? t('joinChecking') : t('createPoll')} onPress={submit} loading={saving} />
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 26 },
  card: { padding: 14, gap: 10 },
  label: { color: c.muted, fontSize: 12, fontWeight: '800', marginBottom: 2 },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, color: c.ink, fontSize: 15,
  },
  inputMulti: { minHeight: 70, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  chipActive: { borderColor: c.green, backgroundColor: c.mint },
  chipText: { color: c.ink, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: c.green },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addOption: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  addOptionText: { color: c.green, fontSize: 14, fontWeight: '700' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  dateText: { color: c.ink, fontSize: 15, fontWeight: '600' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowTitle: { color: c.ink, fontSize: 15, fontWeight: '700' },
  rowSub: { color: c.muted, fontSize: 12, marginTop: 2 },
  checkbox: {
    width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: c.white,
  },
  checkboxOn: { backgroundColor: c.green, borderColor: c.green },
}));
