import React, { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import { useAuth } from '../src/auth/AuthContext';
import { appAlert, appConfirm, toastApi } from '../src/components/DialogHost';
import ScreenHeader from '../src/components/ScreenHeader';
import { useI18n } from '../src/i18n/LanguageContext';
import { Card, colors, Field, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

type PublicChama = {
  _id: string;
  name: string;
  monthly_savings?: number;
  organization_family?: string;
  organization_type?: string;
  createdAt?: string;
  has_public_profile?: boolean;
  public_profile?: {
    tagline?: string;
    purpose?: string;
    description?: string;
    location?: string;
    logo_url?: string;
  } | null;
};

export default function BrowseChamasScreen() {
  const { t } = useI18n();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const chamasQuery = useQuery({
    queryKey: ['chama-directory', 'public'],
    // Public endpoint — works signed-out too.
    queryFn: async () => {
      const res = unwrap<{ chamas?: PublicChama[] }>(await api.get('/chamas/directory/public'));
      return res?.chamas || [];
    },
  });

  const chamas = useMemo(() => {
    const list = chamasQuery.data || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) =>
      [c.name, c.public_profile?.tagline, c.public_profile?.purpose, c.public_profile?.location]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [chamasQuery.data, search]);

  const requestJoin = async (chama: PublicChama) => {
    if (!user) {
      const ok = await appConfirm(t('browseLoginTitle'), t('browseLoginMsg'));
      if (ok) router.push('/(auth)/login' as any);
      return;
    }
    const ok = await appConfirm(
      t('browseJoinTitle'),
      t('browseJoinMsg', { name: chama.name })
    );
    if (!ok) return;
    setJoiningId(chama._id);
    try {
      await api.post(`/chamas/directory/${chama._id}/join`);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('browseJoinSent', { name: chama.name }));
      void queryClient.invalidateQueries({ queryKey: ['workspace-requests'] });
    } catch (error: any) {
      appAlert(t('regErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setJoiningId(null);
    }
  };

  const renderItem = ({ item }: { item: PublicChama }) => {
    const profile = item.public_profile;
    const logo = profile?.logo_url;
    const subtitle = profile?.tagline || profile?.purpose || profile?.description || '';
    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={styles.logoWrap}>
            {logo ? (
              <Image source={{ uri: logo }} style={styles.logo} />
            ) : (
              <View style={[styles.logo, styles.logoFallback]}>
                <Ionicons name="people-circle-outline" size={26} color={colors.green} />
              </View>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
            {subtitle ? <Text style={styles.subtitle} numberOfLines={2}>{subtitle}</Text> : null}
            <View style={styles.metaRow}>
              {profile?.location ? (
                <View style={styles.metaItem}>
                  <Ionicons name="location-outline" size={12} color={colors.muted} />
                  <Text style={styles.metaText}>{profile.location}</Text>
                </View>
              ) : null}
              {item.monthly_savings ? (
                <View style={styles.metaItem}>
                  <Ionicons name="cash-outline" size={12} color={colors.muted} />
                  <Text style={styles.metaText}>KES {Number(item.monthly_savings).toLocaleString()}/mo</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
        <Pressable
          style={({ pressed }) => [styles.joinBtn, (pressed || joiningId === item._id) && { opacity: 0.7 }]}
          onPress={() => void requestJoin(item)}
          disabled={joiningId === item._id}
          accessibilityRole="button"
        >
          <Ionicons name="person-add-outline" size={16} color={colors.white} />
          <Text style={styles.joinBtnText}>
            {joiningId === item._id ? t('browseJoining') : t('browseJoin')}
          </Text>
        </Pressable>
      </Card>
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('browseTitle')} subtitle={t('browseSubtitle')} />
      <View style={styles.searchWrap}>
        <Field
          label={t('browseSearch')}
          value={search}
          onChangeText={setSearch}
          placeholder={t('browseSearchPh')}
          autoCapitalize="none"
        />
      </View>
      <FlatList
        style={styles.listFlex}
        data={chamas}
        keyExtractor={(item) => item._id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={chamasQuery.isRefetching}
            onRefresh={() => void chamasQuery.refetch()}
            tintColor={colors.green}
          />
        }
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Ionicons name="compass-outline" size={30} color={colors.muted} />
            <Text style={styles.emptyText}>
              {chamasQuery.isLoading ? t('loading') : t('browseEmpty')}
            </Text>
          </Card>
        }
      />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  searchWrap: { paddingHorizontal: 20, paddingBottom: 8 },
  listFlex: { flex: 1 },
  list: { padding: 20, gap: 12, paddingTop: 4 },
  card: { padding: 14, gap: 12 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  logoWrap: {},
  logo: { width: 56, height: 56, borderRadius: 14 },
  logoFallback: {
    backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center',
  },
  name: { color: c.ink, fontSize: 15, fontWeight: '800' },
  subtitle: { color: c.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  metaRow: { flexDirection: 'row', gap: 12, marginTop: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: c.muted, fontSize: 11, fontWeight: '700' },
  joinBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 12, paddingVertical: 11,
  },
  joinBtnText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  emptyCard: { alignItems: 'center', gap: 10, paddingVertical: 40 },
  emptyText: { color: c.muted, fontSize: 13, textAlign: 'center' },
}));
