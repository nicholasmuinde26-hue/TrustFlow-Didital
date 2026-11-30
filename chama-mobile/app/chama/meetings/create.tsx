import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../../src/components/ScreenHeader';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../../../src/components/ui';
import { useMeetingActions } from '../../../src/features/meetings/hooks';
import { useI18n } from '../../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../../src/theme/tokens';

export default function CreateMeetingScreen() {
  const { t } = useI18n();
  const actions = useMeetingActions();
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [date, setDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    d.setHours(18, 0, 0, 0);
    return d;
  });
  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<'date' | 'time'>('date');

  const openPicker = (mode: 'date' | 'time') => {
    setPickerMode(mode);
    setShowPicker(true);
  };

  const onChange = (event: DateTimePickerEvent, selected?: Date) => {
    setShowPicker(Platform.OS === 'ios');
    if (event.type === 'set' && selected) {
      const next = new Date(date);
      if (pickerMode === 'date') {
        next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
      } else {
        next.setHours(selected.getHours(), selected.getMinutes());
      }
      setDate(next);
    }
  };

  const formatDate = (d: Date) =>
    d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const formatTime = (d: Date) =>
    d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });

  const submit = () => {
    const trimmed = title.trim();
    if (trimmed.length < 2) {
      appAlert(t('errTitleRequired'), t('errTitleDesc'));
      return;
    }
    if (date.getTime() <= Date.now()) {
      appAlert(t('errFuture'), t('errFutureDesc'));
      return;
    }
    const trimmedLink = link.trim();
    if (trimmedLink && !/^https?:\/\//i.test(trimmedLink)) {
      appAlert(t('errInvalidLink'), t('errInvalidLinkDesc'));
      return;
    }
    actions.create.mutate(
      { title: trimmed, startsAt: date.toISOString(), link: trimmedLink || undefined },
      {
        onSuccess: () => router.back(),
        onError: (e: any) =>
          appAlert(t('errSchedule'), e?.response?.data?.message || e?.message || t('tryAgain')),
      }
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('newMeeting')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <Field
            label={t('titleField')}
            placeholder={t('titlePlaceholder')}
            value={title}
            onChangeText={setTitle}
            maxLength={160}
          />

          <Text style={styles.label}>{t('dateTime')}</Text>
          <View style={styles.pickerRow}>
            <Pressable style={styles.pickerBtn} onPress={() => openPicker('date')}>
              <Ionicons name="calendar-outline" size={18} color={colors.green} />
              <Text style={styles.pickerText}>{formatDate(date)}</Text>
            </Pressable>
            <Pressable style={styles.pickerBtn} onPress={() => openPicker('time')}>
              <Ionicons name="time-outline" size={18} color={colors.green} />
              <Text style={styles.pickerText}>{formatTime(date)}</Text>
            </Pressable>
          </View>
          {showPicker && (
            <DateTimePicker
              value={date}
              mode={pickerMode}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              minimumDate={new Date()}
              onChange={onChange}
            />
          )}

          <Field
            label={t('linkOptional')}
            placeholder="https://meet.google.com/…"
            value={link}
            onChangeText={setLink}
            autoCapitalize="none"
            keyboardType="url"
          />
        </Card>

        <PrimaryButton
          title={actions.create.isPending ? t('scheduling') : t('scheduleMeeting')}
          onPress={submit}
          disabled={actions.create.isPending}
          loading={actions.create.isPending}
        />
        <Text style={styles.hint}>
          {t('createHint')}
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 16 },
  card: { padding: 16, gap: 14 },
  label: { fontSize: 13, fontWeight: '700', color: c.muted },
  pickerRow: { flexDirection: 'row', gap: 10 },
  pickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: c.white,
    minHeight: 48,
  },
  pickerText: { fontSize: 14, fontWeight: '700', color: c.ink, flex: 1 },
  hint: { fontSize: 12, color: c.muted, textAlign: 'center', lineHeight: 17 },
}));
