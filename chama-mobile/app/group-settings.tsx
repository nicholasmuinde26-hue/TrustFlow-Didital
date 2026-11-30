import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useAuth } from '../src/auth/AuthContext';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useGroupSettings, useUpdateGroupSettings } from '../src/features/groupSettings/hooks';
import { GroupType, GroupVisibility, UpdateGroupPayload, ContributionGroupDetails } from '../src/features/groupSettings/api';
import { canManageMembers } from '../src/permissions/permissions';
import { useI18n } from '../src/i18n/LanguageContext';
import { I18nKey } from '../src/constants/i18n';
import { ThemeTokens } from '../src/theme/tokens';

const GROUP_TYPES: { value: GroupType; labelKey: I18nKey }[] = [
  { value: 'party', labelKey: 'typeParty' },
  { value: 'wedding', labelKey: 'typeWedding' },
  { value: 'graduation', labelKey: 'typeGraduation' },
  { value: 'funeral', labelKey: 'typeFuneral' },
  { value: 'birthday', labelKey: 'typeBirthday' },
  { value: 'emergency', labelKey: 'typeEmergency' },
  { value: 'fundraiser', labelKey: 'typeFundraiser' },
  { value: 'community', labelKey: 'typeCommunity' },
  { value: 'other', labelKey: 'typeOther' },
];

const VISIBILITIES: { value: GroupVisibility; labelKey: I18nKey; hintKey: I18nKey }[] = [
  { value: 'private', labelKey: 'visPrivate', hintKey: 'visPrivateHint' },
  { value: 'invite_only', labelKey: 'visInviteOnly', hintKey: 'visInviteOnlyHint' },
  { value: 'public', labelKey: 'visPublic', hintKey: 'visPublicHint' },
];

function toDateInput(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function GroupSettingsForm({ group }: { group: ContributionGroupDetails }) {
  const { t } = useI18n();
  const { refresh } = useAuth();
  const update = useUpdateGroupSettings();

  const [name, setName] = useState(group.name || '');
  const [description, setDescription] = useState(group.description || '');
  const [groupType, setGroupType] = useState<GroupType>(
    (GROUP_TYPES.some((g) => g.value === group.type) ? group.type : 'other') as GroupType
  );
  const [eventDate, setEventDate] = useState(toDateInput(group.event_date));
  const [location, setLocation] = useState(group.location || '');
  const [visibility, setVisibility] = useState<GroupVisibility>(
    (['private', 'invite_only', 'public'].includes(String(group.visibility))
      ? group.visibility
      : 'invite_only') as GroupVisibility
  );

  const save = () => {
    if (name.trim().length < 2) {
      appAlert(t('errGroupName'), '');
      return;
    }
    if (eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(eventDate.trim())) {
      appAlert(t('invalidDate'), t('extendDateHint'));
      return;
    }

    const payload: UpdateGroupPayload = {};
    if (name.trim() !== (group?.name || '')) payload.name = name.trim();
    const desc = description.trim();
    if (desc !== (group?.description || '')) payload.description = desc || null;
    if (groupType !== group?.type) payload.type = groupType;
    const ev = eventDate.trim();
    if (ev !== toDateInput(group?.event_date)) payload.event_date = ev || null;
    const loc = location.trim();
    if (loc !== (group?.location || '')) payload.location = loc || null;
    if (visibility !== group?.visibility) payload.visibility = visibility;

    if (Object.keys(payload).length === 0) {
      appAlert(t('noChanges'), '');
      return;
    }

    update.mutate(payload, {
      onSuccess: async () => {
        appAlert(t('changesSaved'), '');
        await refresh();
      },
      onError: (e: any) =>
        appAlert(t('errSaveSettings'), e?.response?.data?.message || e?.message || t('tryAgain')),
    });
  };

  return (
    <>
      <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('settingsProfileSection')}</Text>
                <Text style={styles.label}>{t('settingsNameLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder={t('settingsNamePlaceholder')}
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.label}>{t('settingsDescLabel')}</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={description}
                  onChangeText={setDescription}
                  placeholder={t('settingsDescPlaceholder')}
                  placeholderTextColor={colors.muted}
                  multiline
                />
                <Text style={styles.label}>{t('settingsLocationLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={location}
                  onChangeText={setLocation}
                  placeholder={t('settingsLocationPlaceholder')}
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.label}>{t('settingsEventLabel')}</Text>
                <TextInput
                  style={styles.input}
                  value={eventDate}
                  onChangeText={setEventDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                />
                <Text style={styles.hint}>{t('settingsEventHint')}</Text>
              </Card>

              <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('settingsTypeLabel')}</Text>
                <View style={styles.chipWrap}>
                  {GROUP_TYPES.map((g) => {
                    const active = groupType === g.value;
                    return (
                      <Pressable
                        key={g.value}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setGroupType(g.value)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(g.labelKey)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>

              <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('settingsVisibilityLabel')}</Text>
                <Text style={styles.hint}>{t('settingsVisibilityHint')}</Text>
                <View style={styles.chipWrap}>
                  {VISIBILITIES.map((v) => {
                    const active = visibility === v.value;
                    return (
                      <Pressable
                        key={v.value}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setVisibility(v.value)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(v.labelKey)}</Text>
                          <Text style={[styles.chipHint, active && styles.chipHintActive]}>{t(v.hintKey)}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                {group?.join_code ? (
                  <View style={styles.joinCodeRow}>
                    <Ionicons name="key-outline" size={16} color={colors.green} />
                    <Text style={styles.joinCodeText}>{group.join_code}</Text>
                  </View>
                ) : null}
              </Card>

      <PrimaryButton
        title={update.isPending ? '…' : t('saveChanges')}
        onPress={save}
      />
    </>
  );
}

export default function GroupSettingsScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  const canManage = canManageMembers(role, type);
  const settingsQuery = useGroupSettings(canManage);
  const group = settingsQuery.data;

  if (!canManage) {
    return (
      <Screen>
        <ScreenHeader title={t('groupSettingsTitle')} subtitle={t('groupSettingsSub')} />
        <EmptyState icon="lock-closed-outline" title={t('organizersOnly')} description={t('manageOrganizerOnly')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={t('groupSettingsTitle')} subtitle={t('groupSettingsSub')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {settingsQuery.isLoading || !group ? (
            <Card><LoadingSkeleton width="100%" height={320} /></Card>
          ) : (
            <GroupSettingsForm key={String(group._id)} group={group} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 36 },
  sectionCard: { gap: 10 },
  sectionTitle: { color: c.ink, fontSize: 16, fontWeight: '900' },
  label: { color: c.ink, fontSize: 13, fontWeight: '800', marginTop: 4 },
  hint: { color: c.muted, fontSize: 12 },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    backgroundColor: c.paper, color: c.ink,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    backgroundColor: c.white, paddingVertical: 9, paddingHorizontal: 14,
    maxWidth: '100%',
  },
  chipActive: { borderColor: c.green, backgroundColor: c.mint },
  chipText: { color: c.ink, fontSize: 13, fontWeight: '800' },
  chipTextActive: { color: c.green },
  chipHint: { color: c.muted, fontSize: 10, marginTop: 1 },
  chipHintActive: { color: c.green },
  joinCodeRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: c.paper, borderRadius: 12, padding: 12,
  },
  joinCodeText: { color: c.ink, fontSize: 15, fontWeight: '900', letterSpacing: 1 },
}));
