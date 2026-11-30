import React, { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import { useAuth } from '../src/auth/AuthContext';
import { useI18n } from '../src/i18n/LanguageContext';
import ScreenHeader from '../src/components/ScreenHeader';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

export default function ProfileScreen() {
  const { t } = useI18n();
  const { refresh } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [original, setOriginal] = useState({ name: '', email: '', phone: '', avatar: '' });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = unwrap<any>(await api.get('/auth/me'));
        const u = res?.user ?? res;
        if (active && u) {
          const orig = { name: u.name || '', email: u.email || '', phone: u.phone || '', avatar: u.avatar_url || '' };
          setOriginal(orig);
          setAvatarUrl(orig.avatar || null);
          setName(orig.name);
          setEmail(orig.email);
          setPhone(orig.phone);
        }
      } catch {
        // leave blank fields; save will surface errors
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const pickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return appAlert(t('profErrTitle'), t('profPhotoPerm'));
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    try {
      // Downscale to a small square so the inline avatar stays lightweight.
      const resized = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{ resize: { width: 256 } }],
        { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      if (resized.base64) {
        setAvatarUrl(`data:image/jpeg;base64,${resized.base64}`);
        setDirty(true);
      }
    } catch {
      appAlert(t('profErrTitle'), t('profPhotoErr'));
    }
  };

  const save = async () => {
    if (!name.trim()) return appAlert(t('regErrTitle'), t('profNameRequired'));
    setSaving(true);
    try {
      // Only send fields the member actually changed.
      const body: Record<string, string> = {};
      if (name.trim() !== original.name) body.name = name.trim();
      if (email.trim() !== original.email) body.email = email.trim();
      if (phone.trim() !== original.phone) body.phone = phone.trim();
      if ((avatarUrl || '') !== original.avatar) body.avatar_url = avatarUrl || '';
      if (Object.keys(body).length === 0) {
        setSaving(false);
        return;
      }
      await api.patch('/auth/me', body);
      await refresh();
      setOriginal({ name: name.trim(), email: email.trim(), phone: phone.trim(), avatar: avatarUrl || '' });
      setDirty(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('profSavedMsg'));
    } catch (error: any) {
      appAlert(t('profErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally { setSaving(false); }
  };

  const mark = (setter: (v: string) => void) => (v: string) => { setter(v); setDirty(true); };

  return (
    <Screen>
      <ScreenHeader title={t('profTitle')} subtitle={t('profSubtitle')} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {loading ? (
            <Card style={styles.card}><Text style={styles.loadingText}>{t('loading')}</Text></Card>
          ) : (
            <Card style={styles.card}>
              <Pressable style={styles.avatarWrap} onPress={pickAvatar} accessibilityRole="button" accessibilityLabel={t('profChangePhoto')}>
                {avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarLetter}>{(name || phone || 'M').slice(0, 1).toUpperCase()}</Text>
                  </View>
                )}
                <View style={styles.cameraBadge}>
                  <Ionicons name="camera" size={13} color={colors.white} />
                </View>
              </Pressable>
              <Text style={styles.avatarHint}>{t('profPhotoHint')}</Text>
              <Field label={t('regFieldName')} value={name} onChangeText={mark(setName)} placeholder={t('regNamePlaceholder')} textContentType="name" />
              <Field label={t('profFieldEmail')} value={email} onChangeText={mark(setEmail)} placeholder="you@example.com" keyboardType="email-address" textContentType="emailAddress" />
              <Field label={t('regFieldPhone')} value={phone} onChangeText={mark(setPhone)} placeholder="0712 345 678" keyboardType="phone-pad" textContentType="telephoneNumber" />

              <View style={styles.tipRow}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.green} />
                <Text style={styles.tipText}>{t('profVerifyTip')}</Text>
              </View>

              <PrimaryButton
                title={dirty ? t('profSaveChanges') : t('profSavedTitle')}
                onPress={save}
                loading={saving}
                disabled={!dirty}
              />
            </Card>
          )}

          <Card style={styles.card}>
            <Text style={styles.sectionTitle}>{t('profSecurityTitle')}</Text>
            <Pressable
              style={styles.linkRow}
              onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push('/settings' as any); }}
              accessibilityRole="button"
            >
              <Ionicons name="lock-closed-outline" size={18} color={colors.green} />
              <Text style={styles.linkText}>{t('profSecurityLink')}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 30 },
  card: { padding: 16, gap: 14 },
  loadingText: { color: c.muted, fontSize: 14, textAlign: 'center', paddingVertical: 12 },
  avatarWrap: { alignSelf: 'center', width: 84, height: 84 },
  avatarImg: { width: 84, height: 84, borderRadius: 26 },
  avatarFallback: { width: 84, height: 84, borderRadius: 26, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: c.green, fontSize: 32, fontWeight: '900' },
  cameraBadge: { position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.white },
  avatarHint: { color: c.muted, fontSize: 12, textAlign: 'center', marginTop: -6 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  tipText: { color: c.muted, fontSize: 12, lineHeight: 18, flex: 1 },
  sectionTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  linkText: { color: c.ink, fontSize: 14, fontWeight: '700', flex: 1 },
}));
