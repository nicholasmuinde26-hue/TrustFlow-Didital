import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import ScreenHeader from '../../src/components/ScreenHeader';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useCreateLegacyImportBatch, useLegacyImportBatches } from '../../src/features/burial/hooks';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

const SOURCE_TYPES = ['paper_register', 'notebook', 'photos', 'mixed', 'manual'] as const;

const humanize = (value?: string | null) =>
  String(value || '—').replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

const STATUS_COLORS: Record<string, string> = {
  draft: colors.muted,
  in_review: colors.orange,
  completed: colors.green,
  cancelled: colors.red,
};

export default function LegacyImportsScreen() {
  const { t } = useI18n();
  const batchesQuery = useLegacyImportBatches();
  const createBatch = useCreateLegacyImportBatch();
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sourceType, setSourceType] = useState<string>('mixed');

  const batches = batchesQuery.data || [];

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed || createBatch.isPending) return;
    createBatch.mutate(
      { name: trimmed, description: description.trim() || undefined, source_type: sourceType },
      {
        onSuccess: (batch: any) => {
          setModalOpen(false);
          setName('');
          setDescription('');
          setSourceType('mixed');
          if (batch?._id) router.push(`/chama/legacy-imports/${batch._id}` as any);
        },
        onError: (e: any) => appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || ''),
      }
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('legacyImports')} subtitle={t('legacyImportsSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={batchesQuery.isRefetching} onRefresh={() => { void batchesQuery.refetch(); }} tintColor={colors.green} />
        }
      >
        {batchesQuery.isLoading ? (
          <Card><SkeletonListItem /><SkeletonListItem /><SkeletonListItem /></Card>
        ) : batchesQuery.isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('checkConnection')} actionLabel={t('retry')} onAction={() => batchesQuery.refetch()} />
        ) : batches.length === 0 ? (
          <EmptyState
            icon="archive-outline"
            title={t('noImportBatches')}
            description={t('noImportBatchesDesc')}
            actionLabel={t('newBatch')}
            onAction={() => setModalOpen(true)}
          />
        ) : (
          <>
            {batches.map((batch) => {
              const counts = batch.record_counts;
              const statusColor = STATUS_COLORS[batch.status] || colors.muted;
              return (
                <Pressable key={batch._id} onPress={() => router.push(`/chama/legacy-imports/${batch._id}` as any)}>
                  <Card style={styles.batchCard}>
                    <View style={styles.batchTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.batchName}>{batch.name}</Text>
                        <Text style={styles.batchMeta}>
                          {humanize(batch.source_type)} · {humanize(batch.status)}
                        </Text>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: `${statusColor}20` }]}>
                        <Text style={[styles.statusText, { color: statusColor }]}>{humanize(batch.status)}</Text>
                      </View>
                    </View>
                    <Text style={styles.batchCounts}>
                      {t('importCounts', {
                        total: counts?.total ?? 0,
                        imported: counts?.imported ?? 0,
                        pending: (counts?.pending ?? 0) + (counts?.verified ?? 0),
                      })}
                    </Text>
                    {batch.description ? <Text style={styles.batchDesc} numberOfLines={2}>{batch.description}</Text> : null}
                  </Card>
                </Pressable>
              );
            })}
            <Pressable style={styles.newBatchBtn} onPress={() => setModalOpen(true)}>
              <Ionicons name="add-circle-outline" size={18} color={colors.green} />
              <Text style={styles.newBatchText}>{t('newBatch')}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{t('newBatch')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('batchNamePh')}
                placeholderTextColor={colors.muted}
                value={name}
                onChangeText={setName}
                maxLength={200}
              />
              <Text style={styles.fieldLabel}>{t('sourceTypeLabel')}</Text>
              <View style={styles.chipWrap}>
                {SOURCE_TYPES.map((type) => (
                  <Pressable
                    key={type}
                    style={[styles.chip, sourceType === type && { backgroundColor: colors.green, borderColor: colors.green }]}
                    onPress={() => setSourceType(type)}
                  >
                    <Text style={[styles.chipText, sourceType === type && { color: colors.white }]}>
                      {humanize(type)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder={t('batchDescPh')}
                placeholderTextColor={colors.muted}
                value={description}
                onChangeText={setDescription}
                multiline
                maxLength={1000}
              />
              <PrimaryButton title={t('createBatch')} disabled={!name.trim() || createBatch.isPending} loading={createBatch.isPending} onPress={submit} />
              <Pressable onPress={() => setModalOpen(false)} style={{ marginTop: 12, alignItems: 'center' }}>
                <Text style={styles.modalCancel}>{t('cancel')}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  batchCard: { gap: 6 },
  batchTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  batchName: { fontSize: 15, fontWeight: '800', color: c.ink },
  batchMeta: { fontSize: 12, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  statusText: { fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  batchCounts: { fontSize: 12, fontWeight: '700', color: c.ink },
  batchDesc: { fontSize: 12, color: c.muted },
  newBatchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: c.green,
    borderRadius: 14,
    paddingVertical: 13,
    marginTop: 4,
  },
  newBatchText: { color: c.green, fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: c.muted, marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: c.white },
  chipText: { fontSize: 13, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
    backgroundColor: c.white,
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
}));
