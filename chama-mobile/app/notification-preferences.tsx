import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api, { unwrap } from '../src/api/client';
import ScreenHeader from '../src/components/ScreenHeader';
import { Card, colors, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import {
  CATEGORIES, CHANNELS,
  getNotificationPreferences, updateCategoryPreferences, updateDefaultChannels,
  updateDoNotDisturb, updateEmailSettings, updateMobileSettings, updateQuietHours,
  type ChannelPrefs, type NotificationPreferences,
} from '../src/features/notifications/preferences';
import { ThemeTokens } from '../src/theme/tokens';

function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.section}>{children.toUpperCase()}</Text>;
}

function ToggleRow({ title, subtitle, value, onChange, disabled }: {
  title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.green }} />
    </View>
  );
}

const DIGESTS = ['immediate', 'hourly', 'daily', 'weekly'];

export default function NotificationPreferencesScreen() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');
  const [quietTouched, setQuietTouched] = useState(false);

  const { data: prefs, isLoading } = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: getNotificationPreferences,
    staleTime: 30_000,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['notification-preferences'] });
  const onError = (e: any) => appAlert(t('profErrTitle'), e?.response?.data?.message || t('loginErrSigninFallback'));

  const save = useMutation({ mutationFn: async (fn: () => Promise<void>) => fn(), onSuccess: refresh, onError });

  const p: NotificationPreferences = prefs || {};
  const channels = p.default_channels || {};
  const quiet = p.quiet_hours || {};
  const dnd = p.do_not_disturb || {};
  const mobile = p.mobile_settings || {};
  const email = p.email_settings || {};

  const catLabel = (c: string) => t(`npCat_${c}`) !== `npCat_${c}` ? t(`npCat_${c}`) : c;

  return (
    <Screen>
      <ScreenHeader title={t('npTitle')} subtitle={t('npSubtitle')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isLoading ? <Text style={styles.loading}>{t('joinChecking')}</Text> : null}

        <SectionLabel>{t('npSilence')}</SectionLabel>
        <Card style={styles.card}>
          <ToggleRow
            title={t('npDnd')}
            subtitle={t('npDndSub')}
            value={Boolean(dnd.enabled)}
            onChange={(v) => save.mutate(() => updateDoNotDisturb(v))}
            disabled={save.isPending}
          />
          <View style={styles.divider} />
          <ToggleRow
            title={t('npQuiet')}
            subtitle={t('npQuietSub')}
            value={Boolean(quiet.enabled)}
            onChange={(v) => {
              const start = quietTouched ? quietStart : quiet.start_time || '';
              const end = quietTouched ? quietEnd : quiet.end_time || '';
              save.mutate(() => updateQuietHours({ enabled: v, start_time: start || undefined, end_time: end || undefined, timezone: quiet.timezone }));
            }}
            disabled={save.isPending}
          />
          {quiet.enabled || quietTouched ? (
            <View style={styles.timeRow}>
              <TextInput
                style={styles.timeInput}
                placeholder={t('npQuietStart')}
                placeholderTextColor={colors.muted}
                value={quietTouched ? quietStart : quiet.start_time || ''}
                onChangeText={(v) => { setQuietTouched(true); setQuietStart(v); }}
                onBlur={() => {
                  if (!quietTouched) return;
                  save.mutate(() => updateQuietHours({
                    enabled: Boolean(quiet.enabled),
                    start_time: quietStart || undefined,
                    end_time: quietEnd || undefined,
                    timezone: quiet.timezone,
                  }));
                  setQuietTouched(false);
                }}
              />
              <Text style={styles.timeSep}>–</Text>
              <TextInput
                style={styles.timeInput}
                placeholder={t('npQuietEnd')}
                placeholderTextColor={colors.muted}
                value={quietTouched ? quietEnd : quiet.end_time || ''}
                onChangeText={(v) => { setQuietTouched(true); setQuietEnd(v); }}
                onBlur={() => {
                  if (!quietTouched) return;
                  save.mutate(() => updateQuietHours({
                    enabled: Boolean(quiet.enabled),
                    start_time: quietStart || undefined,
                    end_time: quietEnd || undefined,
                    timezone: quiet.timezone,
                  }));
                  setQuietTouched(false);
                }}
              />
            </View>
          ) : null}
        </Card>

        <SectionLabel>{t('npChannels')}</SectionLabel>
        <Card style={styles.card}>
          {CHANNELS.map((ch, i) => (
            <React.Fragment key={ch.key}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <ToggleRow
                title={ch.label}
                value={Boolean(channels[ch.key])}
                onChange={(v) => save.mutate(() => updateDefaultChannels({ ...channels, [ch.key]: v }))}
                disabled={save.isPending}
              />
            </React.Fragment>
          ))}
        </Card>

        <SectionLabel>{t('npByCategory')}</SectionLabel>
        <Card style={styles.card}>
          {CATEGORIES.map((cat, i) => {
            const cp = p.category_preferences?.[cat] || {};
            return (
              <React.Fragment key={cat}>
                {i > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.row}>
                  <Text style={[styles.rowTitle, { flex: 1 }]}>{catLabel(cat)}</Text>
                  <View style={styles.catToggles}>
                    <Text style={styles.catToggleLabel}>Push</Text>
                    <Switch
                      value={Boolean(cp.push)}
                      onValueChange={(v) => save.mutate(() => updateCategoryPreferences(cat, { push: v }))}
                      disabled={save.isPending}
                      trackColor={{ true: colors.green }}
                    />
                    <Text style={styles.catToggleLabel}>App</Text>
                    <Switch
                      value={cp.in_app !== false}
                      onValueChange={(v) => save.mutate(() => updateCategoryPreferences(cat, { in_app: v }))}
                      disabled={save.isPending}
                      trackColor={{ true: colors.green }}
                    />
                  </View>
                </View>
              </React.Fragment>
            );
          })}
        </Card>

        <SectionLabel>{t('npMobile')}</SectionLabel>
        <Card style={styles.card}>
          <ToggleRow
            title={t('npSound')}
            subtitle={t('npSoundSub')}
            value={mobile.sound_enabled !== false}
            onChange={(v) => save.mutate(() => updateMobileSettings({ ...mobile, sound_enabled: v }))}
            disabled={save.isPending}
          />
        </Card>

        <SectionLabel>{t('npEmail')}</SectionLabel>
        <Card style={styles.card}>
          <View style={styles.row}>
            <Text style={[styles.rowTitle, { flex: 1 }]}>{t('npDigest')}</Text>
            <View style={styles.chipRow}>
              {DIGESTS.map((d) => {
                const active = (email.digest_frequency || 'immediate') === d;
                return (
                  <Text
                    key={d}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => save.mutate(() => updateEmailSettings({ ...email, digest_frequency: d }))}
                  >
                    {t(`npDigest_${d}`)}
                  </Text>
                );
              })}
            </View>
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 26 },
  section: { color: c.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1, marginTop: 7 },
  card: { padding: 14, gap: 4 },
  loading: { color: c.muted, textAlign: 'center', paddingVertical: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowTitle: { color: c.ink, fontSize: 15, fontWeight: '700' },
  rowSub: { color: c.muted, fontSize: 12, marginTop: 2 },
  divider: { height: 1, backgroundColor: c.line },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  timeInput: {
    flex: 1, borderWidth: 1, borderColor: c.line, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 8, color: c.ink, fontSize: 14,
  },
  timeSep: { color: c.muted, fontSize: 16 },
  catToggles: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  catToggleLabel: { color: c.muted, fontSize: 11, fontWeight: '700' },
  chipRow: { flexDirection: 'row', gap: 6 },
  chip: {
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
    borderWidth: 1, borderColor: c.line, color: c.ink, fontSize: 12, fontWeight: '700',
    overflow: 'hidden',
  },
  chipActive: { borderColor: c.green, backgroundColor: c.mint, color: c.green },
}));
