import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import ScreenHeader from '../src/components/ScreenHeader';
import { useI18n } from '../src/i18n/LanguageContext';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

type InvitePreview = {
  chama?: { name?: string; type?: string; member_count?: number };
  group?: { name?: string; type?: string };
  name?: string;
  type?: string;
  status?: string;
  expires_at?: string;
};

export default function JoinScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ token?: string }>();
  const [code, setCode] = useState(String(params.token || ''));
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [accepting, setAccepting] = useState(false);

  const inviteName =
    preview?.chama?.name || preview?.group?.name || preview?.name || t('joinThisGroup');

  const lookup = async () => {
    const token = code.trim();
    if (!token) return setError(t('joinNeedCode'));
    setError('');
    setLoading(true);
    try {
      const res = unwrap<any>(await api.get(`/chama-invitations/${encodeURIComponent(token)}`));
      setPreview(res?.invitation || res?.data || res);
    } catch (err: any) {
      setPreview(null);
      setError(err?.response?.data?.message || t('joinNotFound'));
    } finally {
      setLoading(false);
    }
  };

  const accept = async () => {
    const token = code.trim();
    if (!token) return;
    setError('');
    setAccepting(true);
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await api.post(`/chama-invitations/${encodeURIComponent(token)}/accept`);
      router.replace('/(tabs)' as any);
    } catch (err: any) {
      setError(err?.response?.data?.message || t('joinAcceptFailed'));
    } finally {
      setAccepting(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('joinTitle')} subtitle={t('joinSubtitle')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Card style={styles.card}>
            <Ionicons name="ticket-outline" size={28} color={colors.green} />
            <Text style={styles.hint}>{t('joinHint')}</Text>
            <TextInput
              style={styles.input}
              placeholder={t('joinPlaceholder')}
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              value={code}
              onChangeText={setCode}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}

            {!preview ? (
              <PrimaryButton
                title={loading ? t('joinChecking') : t('joinFind')}
                onPress={lookup}
                loading={loading}
                disabled={loading}
              />
            ) : (
              <View style={styles.previewBox}>
                <Text style={styles.previewName}>{inviteName}</Text>
                <Text style={styles.previewMeta}>
                  {[preview.chama?.type || preview.type, preview.status].filter(Boolean).join(' · ')}
                </Text>
                <PrimaryButton
                  title={accepting ? t('joinJoining') : t('joinAccept')}
                  onPress={accept}
                  loading={accepting}
                  disabled={accepting}
                />
                <Pressable onPress={() => setPreview(null)} style={styles.backLink}>
                  <Text style={styles.backLinkText}>{t('joinDifferentCode')}</Text>
                </Pressable>
              </View>
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  card: { alignItems: 'center', gap: 14, paddingVertical: 26 },
  hint: { color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  input: {
    alignSelf: 'stretch',
    minHeight: 52, borderWidth: 1, borderColor: c.line,
    borderRadius: 14, paddingHorizontal: 16,
    backgroundColor: c.paper, color: c.ink,
    fontSize: 16, fontWeight: '700', textAlign: 'center',
  },
  error: { color: c.red, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  previewBox: { alignSelf: 'stretch', gap: 12, alignItems: 'center' },
  previewName: { color: c.ink, fontSize: 18, fontWeight: '900' },
  previewMeta: { color: c.muted, fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  backLink: { paddingVertical: 8 },
  backLinkText: { color: c.green, fontSize: 13, fontWeight: '800' },
}));
