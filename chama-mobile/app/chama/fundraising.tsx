import React, { useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../src/auth/AuthContext';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import api, { unwrap } from '../../src/api/client';
import { burialApi } from '../../src/features/burial/api';
import ScreenHeader from '../../src/components/ScreenHeader';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const CAMPAIGN_INITIAL = { title: '', linkedCaseId: '', target: '', deadline: '', description: '' };
const RECEIPT_INITIAL = { donor_name: '', amount: '', method: 'cash', reference: '', anonymous: false };
const METHODS: { value: string; labelKey: 'payMethod_cash' | 'payMethod_mpesa' | 'payMethod_bank' }[] = [
  { value: 'cash', labelKey: 'payMethod_cash' },
  { value: 'mpesa', labelKey: 'payMethod_mpesa' },
  { value: 'bank', labelKey: 'payMethod_bank' },
];

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : null;

export default function FundraisingScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const { role } = useWorkspace();
  const workspaceId = workspace?._id || workspace?.id;
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'active' | 'completed'>('active');
  const [campaignModal, setCampaignModal] = useState(false);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [campaignForm, setCampaignForm] = useState(CAMPAIGN_INITIAL);
  const [receiptForm, setReceiptForm] = useState(RECEIPT_INITIAL);
  const [busy, setBusy] = useState(false);

  const canManage = ['treasurer', 'chairperson'].includes(role);

  const campaignsQuery = useQuery({
    queryKey: ['fundraising', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => burialApi.listCampaigns(String(workspaceId)),
    staleTime: 30_000,
  });

  const casesQuery = useQuery({
    queryKey: ['burial-cases', workspaceId],
    enabled: Boolean(workspaceId) && canManage,
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/burial-chama/chama/${workspaceId}/cases`));
      const list = Array.isArray(res) ? res : res?.cases || res?.data || [];
      return Array.isArray(list) ? list : [];
    },
    staleTime: 60_000,
  });

  const allCampaigns = campaignsQuery.data || [];
  const activeCampaigns = allCampaigns.filter((c: any) => c.status === 'active');
  const completedCampaigns = allCampaigns.filter((c: any) => c.status !== 'active');
  const displayedCampaigns = filter === 'active' ? activeCampaigns : completedCampaigns;

  const totalRaised = allCampaigns.reduce((s: number, c: any) => s + Number(c.raised_amount || 0), 0);
  const totalOutstanding = allCampaigns.reduce(
    (s: number, c: any) => s + Math.max(Number(c.target_amount || 0) - Number(c.raised_amount || 0), 0),
    0
  );

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['fundraising', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['burial-cases', workspaceId] });
  };

  const runMutation = async (fn: () => Promise<unknown>, successKey: I18nKey) => {
    setBusy(true);
    try {
      await fn();
      refresh();
      appAlert(t('actionDone'), t(successKey));
      return true;
    } catch (e: any) {
      appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || '');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const caseLabel = (caseId: any) => {
    const c = (casesQuery.data || []).find((item: any) => String(item._id) === String(caseId));
    return c ? `${c.case_number || ''} ${humanizeCase(c)}`.trim() : null;
  };

  const humanizeCase = (c: any) =>
    c.deceased?.full_name ||
    [c.deceased?.first_name, c.deceased?.last_name].filter(Boolean).join(' ');

  const submitCampaign = () =>
    runMutation(
      () => burialApi.createCampaign(String(workspaceId), {
        title: campaignForm.title.trim(),
        case_id: campaignForm.linkedCaseId || undefined,
        target_amount: Number(campaignForm.target),
        deadline: campaignForm.deadline || undefined,
        description: campaignForm.description.trim(),
      }),
      'campaignSaved'
    ).then((ok) => { if (ok) { setCampaignModal(false); setCampaignForm(CAMPAIGN_INITIAL); } });

  const campaignValid = campaignForm.title.trim().length >= 3 && Number(campaignForm.target) > 0;

  const submitReceipt = () => {
    if (!receiptFor) return;
    const campaignId = receiptFor;
    runMutation(
      () => burialApi.recordCampaignContribution(String(workspaceId), campaignId, {
        donor_name: receiptForm.donor_name.trim(),
        anonymous: receiptForm.anonymous,
        amount: Number(receiptForm.amount),
        method: receiptForm.method,
        reference: receiptForm.reference.trim(),
      }),
      'receiptRecorded'
    ).then((ok) => { if (ok) { setReceiptFor(null); setReceiptForm(RECEIPT_INITIAL); } });
  };

  const receiptValid = Number(receiptForm.amount) > 0;

  const shareWhatsApp = (campaign: any) => {
    const raised = Number(campaign.raised_amount || 0);
    const target = Number(campaign.target_amount || 0);
    const remaining = Math.max(target - raised, 0);
    const message = `Harambee: ${campaign.title}\nTarget: ${formatKes(target)}\nRaised: ${formatKes(raised)}\nStill needed: ${formatKes(remaining)}${campaign.deadline ? `\nDeadline: ${fmtDate(campaign.deadline)}` : ''}\n\nPlease contribute what you can.`;
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`).catch(() => {});
  };

  return (
    <Screen>
      <ScreenHeader title={t('fundraising')} />

      {canManage && (
        <View style={styles.actionRow}>
          <Pressable style={styles.actionChip} onPress={() => setCampaignModal(true)}>
            <Ionicons name="add" size={16} color={colors.green} />
            <Text style={styles.actionChipText}>{t('startHarambee')}</Text>
          </Pressable>
        </View>
      )}

      {/* Stats */}
      <View style={styles.statsRow}>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{activeCampaigns.length}</Text>
          <Text style={styles.statLabel}>{t('statActive')}</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue} numberOfLines={1}>{formatKes(totalRaised)}</Text>
          <Text style={styles.statLabel}>{t('statRaised')}</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue} numberOfLines={1}>{formatKes(totalOutstanding)}</Text>
          <Text style={styles.statLabel}>{t('statOutstanding')}</Text>
        </Card>
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterTabs}>
        <Pressable
          style={[styles.filterTab, filter === 'active' && styles.filterTabActive]}
          onPress={() => setFilter('active')}
        >
          <Text style={[styles.filterTabText, filter === 'active' && styles.filterTabTextActive]}>
            {t('filterActiveCount', { count: activeCampaigns.length })}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterTab, filter === 'completed' && styles.filterTabActive]}
          onPress={() => setFilter('completed')}
        >
          <Text style={[styles.filterTabText, filter === 'completed' && styles.filterTabTextActive]}>
            {t('filterCompletedCount', { count: completedCampaigns.length })}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={campaignsQuery.isRefetching} onRefresh={refresh} tintColor={colors.green} />
        }
      >
        {campaignsQuery.isLoading ? (
          <Card><SkeletonListItem /><SkeletonListItem /><SkeletonListItem /></Card>
        ) : displayedCampaigns.length === 0 ? (
          <Card>
            <EmptyState
              icon="megaphone-outline"
              title={filter === 'active' ? t('noActiveCampaigns') : t('noCompletedCampaigns')}
              description={filter === 'active' ? t('noActiveCampaignsDesc') : t('noCompletedCampaignsDesc')}
              style={{ padding: 24 }}
            />
          </Card>
        ) : (
          displayedCampaigns.map((campaign: any) => {
            const raised = Number(campaign.raised_amount || 0);
            const target = Number(campaign.target_amount || 0);
            const pct = target ? Math.min(Math.round((raised / target) * 100), 100) : 0;
            const linked = caseLabel(campaign.case_id);
            return (
              <Card key={campaign._id} style={styles.campaignCard}>
                <View style={styles.campaignTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.campaignTitle}>{campaign.title}</Text>
                    <Text style={styles.campaignSub}>
                      {linked || campaign.description || t('generalWelfare')}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: campaign.status === 'active' ? `${colors.green}18` : `${colors.muted}18` }]}>
                    <Text style={[styles.statusText, { color: campaign.status === 'active' ? colors.green : colors.muted }]}>
                      {String(campaign.status || '').replace(/_/g, ' ')}
                    </Text>
                  </View>
                </View>

                <View style={styles.progressRow}>
                  <Text style={styles.progressRaised}>{formatKes(raised)}</Text>
                  <Text style={styles.progressTarget}>{t('ofTarget', { target: formatKes(target) })}</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${pct}%` }]} />
                </View>

                <View style={styles.campaignMeta}>
                  <Text style={styles.campaignMetaText}>
                    {campaign.deadline ? `${t('deadlineLabel')} ${fmtDate(campaign.deadline)}` : t('noDeadline')}
                  </Text>
                  <Pressable onPress={() => shareWhatsApp(campaign)} style={styles.shareBtn}>
                    <Ionicons name="logo-whatsapp" size={14} color={colors.green} />
                    <Text style={styles.shareText}>{t('shareWhatsApp')}</Text>
                  </Pressable>
                </View>

                {canManage && campaign.status === 'active' && (
                  <Pressable
                    style={styles.recordBtn}
                    onPress={() => { setReceiptForm(RECEIPT_INITIAL); setReceiptFor(String(campaign._id)); }}
                  >
                    <Ionicons name="cash-outline" size={15} color={colors.green} />
                    <Text style={styles.recordBtnText}>{t('recordContribution')}</Text>
                  </Pressable>
                )}
              </Card>
            );
          })
        )}

        {campaignsQuery.isError && (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorTitle}>{t('campaignsLoadError')}</Text>
          </Card>
        )}
      </ScrollView>

      {/* Start harambee modal */}
      <Modal visible={campaignModal} transparent animationType="slide" onRequestClose={() => setCampaignModal(false)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('startHarambee')}</Text>
            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              <TextInput style={styles.input} placeholder={t('campaignTitlePh')} placeholderTextColor={colors.muted} value={campaignForm.title} onChangeText={(v) => setCampaignForm({ ...campaignForm, title: v })} maxLength={150} />

              {(casesQuery.data || []).length > 0 && (
                <>
                  <Text style={styles.modalLabel}>{t('linkCaseLabel')}</Text>
                  <View style={styles.chipWrap}>
                    <Pressable
                      style={[styles.chip, !campaignForm.linkedCaseId && styles.chipActive]}
                      onPress={() => setCampaignForm({ ...campaignForm, linkedCaseId: '' })}
                    >
                      <Text style={[styles.chipText, !campaignForm.linkedCaseId && styles.chipTextActive]}>{t('noLink')}</Text>
                    </Pressable>
                    {(casesQuery.data || []).map((c: any) => (
                      <Pressable
                        key={c._id}
                        style={[styles.chip, campaignForm.linkedCaseId === String(c._id) && styles.chipActive]}
                        onPress={() => setCampaignForm({ ...campaignForm, linkedCaseId: String(c._id) })}
                      >
                        <Text style={[styles.chipText, campaignForm.linkedCaseId === String(c._id) && styles.chipTextActive]} numberOfLines={1}>
                          {c.case_number || humanizeCase(c)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              <View style={styles.row2}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('targetAmountPh')} placeholderTextColor={colors.muted} value={campaignForm.target} onChangeText={(v) => setCampaignForm({ ...campaignForm, target: v })} keyboardType="decimal-pad" />
                <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('deadlinePh')} placeholderTextColor={colors.muted} value={campaignForm.deadline} onChangeText={(v) => setCampaignForm({ ...campaignForm, deadline: v })} maxLength={10} />
              </View>
              <TextInput style={styles.input} placeholder={t('campaignNotesPh')} placeholderTextColor={colors.muted} value={campaignForm.description} onChangeText={(v) => setCampaignForm({ ...campaignForm, description: v })} maxLength={500} />
            </ScrollView>
            <PrimaryButton title={busy ? t('submitting') : t('createHarambee')} onPress={submitCampaign} disabled={!campaignValid || busy} loading={busy} />
            <Pressable onPress={() => setCampaignModal(false)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Record contribution modal */}
      <Modal visible={Boolean(receiptFor)} transparent animationType="slide" onRequestClose={() => setReceiptFor(null)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('recordContribution')}</Text>
            <Text style={styles.modalLabel}>
              {allCampaigns.find((c: any) => String(c._id) === receiptFor)?.title || ''}
            </Text>
            <View style={styles.row2}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder={t('donorNamePh')}
                placeholderTextColor={colors.muted}
                value={receiptForm.donor_name}
                onChangeText={(v) => setReceiptForm({ ...receiptForm, donor_name: v })}
                maxLength={150}
                editable={!receiptForm.anonymous}
              />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder={t('amountPh')} placeholderTextColor={colors.muted} value={receiptForm.amount} onChangeText={(v) => setReceiptForm({ ...receiptForm, amount: v })} keyboardType="decimal-pad" />
            </View>
            <View style={styles.chipWrap}>
              {METHODS.map((m) => (
                <Pressable
                  key={m.value}
                  style={[styles.chip, receiptForm.method === m.value && styles.chipActive]}
                  onPress={() => setReceiptForm({ ...receiptForm, method: m.value })}
                >
                  <Text style={[styles.chipText, receiptForm.method === m.value && styles.chipTextActive]}>{t(m.labelKey)}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput style={styles.input} placeholder={t('paymentRefPh')} placeholderTextColor={colors.muted} value={receiptForm.reference} onChangeText={(v) => setReceiptForm({ ...receiptForm, reference: v })} maxLength={100} />
            <Pressable
              style={styles.anonRow}
              onPress={() => setReceiptForm({ ...receiptForm, anonymous: !receiptForm.anonymous, donor_name: receiptForm.anonymous ? receiptForm.donor_name : '' })}
            >
              <View style={[styles.toggleBox, receiptForm.anonymous && styles.toggleBoxOn]}>
                {receiptForm.anonymous && <Ionicons name="checkmark" size={12} color={colors.white} />}
              </View>
              <Text style={styles.toggleText}>{t('anonymousDonor')}</Text>
            </Pressable>
            <PrimaryButton title={busy ? t('submitting') : t('saveReceipt')} onPress={submitReceipt} disabled={!receiptValid || busy} loading={busy} />
            <Pressable onPress={() => setReceiptFor(null)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  actionRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: c.mint,
    borderWidth: 1,
    borderColor: c.line,
  },
  actionChipText: { fontSize: 13, fontWeight: '800', color: c.green },
  statsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginBottom: 12 },
  statCard: { flex: 1, alignItems: 'center', paddingVertical: 12, gap: 2 },
  statValue: { fontSize: 15, fontWeight: '800', color: c.ink },
  statLabel: { fontSize: 10, fontWeight: '700', color: c.muted, textTransform: 'uppercase' },
  filterTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 16 },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 100,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: 'center',
  },
  filterTabActive: { backgroundColor: c.green, borderColor: c.green },
  filterTabText: { color: c.muted, fontSize: 12, fontWeight: '700' },
  filterTabTextActive: { color: c.white },
  content: { gap: 14, paddingHorizontal: 16, paddingBottom: 24 },
  campaignCard: { gap: 10 },
  campaignTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  campaignTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  campaignSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  statusText: { fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  progressRaised: { fontSize: 14, fontWeight: '800', color: c.ink },
  progressTarget: { fontSize: 12, color: c.muted },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: c.mint, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: c.green },
  campaignMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  campaignMetaText: { fontSize: 11, color: c.muted },
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shareText: { fontSize: 12, fontWeight: '700', color: c.green },
  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
  },
  recordBtnText: { fontSize: 13, fontWeight: '800', color: c.green },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  errorTitle: { color: c.red, fontSize: 14, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalLabel: { fontSize: 13, fontWeight: '600', color: c.muted, marginTop: 4 },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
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
  row2: { flexDirection: 'row', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
    maxWidth: 200,
  },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 13, fontWeight: '700', color: c.muted },
  chipTextActive: { color: c.white },
  anonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  toggleBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBoxOn: { backgroundColor: c.green, borderColor: c.green },
  toggleText: { fontSize: 13, fontWeight: '600', color: c.ink, flex: 1 },
}));
