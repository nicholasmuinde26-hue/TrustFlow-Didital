import React, { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import { useBeneficiaries } from '../../src/features/burial/hooks';
import { Beneficiary } from '../../src/features/burial/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function BeneficiariesScreen() {
  const { t } = useI18n();
  const query = useBeneficiaries();
  const [search, setSearch] = useState('');

  const fullName = (b: Beneficiary) =>
    [b.first_name, b.other_names, b.last_name].filter(Boolean).join(' ') || t('beneficiaryFallback');

  const beneficiaries = useMemo<Beneficiary[]>(() => {
    const list = query.data || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (b) =>
        [b.first_name, b.other_names, b.last_name].filter(Boolean).join(' ').toLowerCase().includes(q) ||
        (b.relationship || '').toLowerCase().includes(q)
    );
  }, [query.data, search]);

  return (
    <Screen>
      <ScreenHeader title={t('beneficiaries')} subtitle={t('benefSub')} />
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('benefSearchPh')}
          placeholderTextColor="#98a8a0"
          value={search}
          onChangeText={setSearch}
        />
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} tintColor={colors.green} />
        }
      >
        {query.isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : query.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('benefLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={() => { void query.refetch(); }}
          />
        ) : beneficiaries.length === 0 ? (
          <EmptyState
            icon="people-circle-outline"
            title={search ? t('noMatches') : t('noBeneficiaries')}
            description={search ? t('noMatchesDesc') : t('noBeneficiariesDesc')}
          />
        ) : (
          beneficiaries.map((b) => (
            <Card key={b._id} style={styles.rowCard}>
              <View style={styles.avatar}>
                <Ionicons name="person" size={18} color={colors.green} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{fullName(b)}</Text>
                <Text style={styles.sub}>{b.relationship || t('beneficiaryFallback')}</Text>
              </View>
              <View style={[styles.chip, { backgroundColor: colors.mint }]}>
                <Text style={styles.chipText}>{b.eligibility_status || t('eligible')}</Text>
              </View>
            </Card>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: c.white,
  },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: c.ink },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40, gap: 10 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 15, fontWeight: '700', color: c.ink },
  sub: { fontSize: 12, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  chipText: { color: c.green, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
}));
