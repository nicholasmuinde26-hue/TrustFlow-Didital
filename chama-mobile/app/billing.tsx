import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { unwrap } from '../src/api/client';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

function useBilling() {
  const { activeWorkspace, type, isOfficial } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isChama = type === 'chama' || type === 'burial-chama';
  const base = `/chamas/${workspaceId}/billing`;

  const summary = useQuery({
    queryKey: ['billing-summary', workspaceId],
    enabled: Boolean(workspaceId && isChama),
    queryFn: async () => unwrap<any>(await api.get(base)),
    staleTime: 60_000,
  });
  const plans = useQuery({
    queryKey: ['billing-plans', workspaceId],
    enabled: Boolean(workspaceId && isChama),
    queryFn: async () => unwrap<any[]>(await api.get(`${base}/plans`)),
    staleTime: 300_000,
  });
  const invoices = useQuery({
    queryKey: ['billing-invoices', workspaceId],
    enabled: Boolean(workspaceId && isChama && isOfficial),
    queryFn: async () => unwrap<any[]>(await api.get(`${base}/invoices`)),
    staleTime: 30_000,
  });

  return { summary, plans, invoices, base, isChama };
}

export default function BillingScreen() {
  const { t } = useI18n();
  const { summary, plans, invoices, base, isChama } = useBilling();
  const queryClient = useQueryClient();
  const { isOfficial, role } = useWorkspace();
  const [busyPlan, setBusyPlan] = useState<string | null>(null);

  const data: any = summary.data || {};
  const planList: any[] = useMemo(() => {
    const d: any = plans.data;
    return Array.isArray(d) ? d : d?.plans || [];
  }, [plans.data]);
  const invoiceList: any[] = useMemo(() => {
    const d: any = invoices.data;
    return Array.isArray(d) ? d : d?.invoices || [];
  }, [invoices.data]);
  const currentPlan = data?.plan;
  const openInvoice = data?.open_invoice;
  const access = data?.access || {};
  const canPay = role === 'treasurer';
  const canManage = isOfficial;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['billing-summary'] });
    void queryClient.invalidateQueries({ queryKey: ['billing-plans'] });
    void queryClient.invalidateQueries({ queryKey: ['billing-invoices'] });
  };

  const choosePlan = async (planCode: string) => {
    setBusyPlan(planCode);
    try {
      await api.post(`${base}/invoices`, { plan_code: planCode, months: 1 });
      toastApi.success(t('billingInvoiceCreated'));
      refresh();
    } catch (e: any) {
      appAlert(t('billingFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    } finally {
      setBusyPlan(null);
    }
  };

  const payInvoice = async (invoiceId: string) => {
    try {
      const res = await api.post(`${base}/invoices/${invoiceId}/pay`, {});
      const msg = unwrap<any>(res)?.message;
      appAlert(t('billingPayTitle'), msg || t('billingPaySub'));
      refresh();
    } catch (e: any) {
      appAlert(t('billingFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  const switchFree = () => {
    appAlert(t('billingSwitchFreeTitle'), t('billingSwitchFreeSub'), [
      { text: t('cancelLabel'), style: 'cancel' },
      {
        text: t('billingSwitchFree'),
        style: 'destructive',
        onPress: () =>
          void api
            .post(`${base}/switch-to-free`, {})
            .then(() => { toastApi.success(t('billingSwitchedFree')); refresh(); })
            .catch((e: any) => appAlert(t('billingFailed'), e?.response?.data?.message || e?.message || t('tryAgain'))),
      },
    ]);
  };

  if (!isChama) {
    return (
      <Screen>
        <ScreenHeader title={t('billingTitle')} subtitle={t('billingSub')} />
        <EmptyState icon="card-outline" title={t('billingChamaOnly')} description={t('billingChamaOnlyDesc')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={t('billingTitle')} subtitle={t('billingSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={summary.isRefetching || plans.isRefetching}
            onRefresh={refresh}
            tintColor={colors.green}
          />
        }
      >
        {summary.isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : summary.isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={refresh} />
        ) : (
          <>
            {/* Current plan card */}
            <Card style={styles.planCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.planName}>{currentPlan?.name || data?.plan_name || t('billingNoPlan')}</Text>
                <Text style={styles.planMeta}>
                  {[
                    currentPlan?.price_monthly != null ? `${formatKes(Number(currentPlan.price_monthly))}/mo` : '',
                    currentPlan?.max_members ? `${currentPlan.max_members} ${t('billingMembers')}` : '',
                    data?.status || access?.status || '',
                    data?.trial_ends_at ? `${t('billingTrialEnds')} ${String(data.trial_ends_at).slice(0, 10)}` : '',
                  ].filter(Boolean).join(' · ')}
                </Text>
                {access?.read_only && (
                  <Text style={styles.readOnly}>{t('billingReadOnly')}</Text>
                )}
              </View>
              <Ionicons name="ribbon" size={22} color={colors.green} />
            </Card>

            {/* Open invoice */}
            {openInvoice && (
              <Card style={styles.invoiceCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.invoiceTitle}>{openInvoice.plan_name || openInvoice.plan_code}</Text>
                  <Text style={styles.invoiceSub}>
                    {openInvoice.number} · {openInvoice.months} {t('billingMonths')} · {formatKes(Number(openInvoice.amount))}
                    {Number(openInvoice.credit) > 0 ? ` (−${formatKes(Number(openInvoice.credit))} ${t('billingCredit')})` : ''}
                  </Text>
                </View>
                {canPay && (
                  <Pressable style={({ pressed }) => [styles.payBtn, pressed && { opacity: 0.85 }]} onPress={() => void payInvoice(String(openInvoice._id))} accessibilityRole="button">
                    <Ionicons name="phone-portrait-outline" size={14} color="#fff" />
                    <Text style={styles.payBtnText}>{t('billingPay')}</Text>
                  </Pressable>
                )}
              </Card>
            )}

            {/* Plans */}
            {canManage && planList.length > 0 && (
              <>
                <Text style={styles.section}>{t('billingChoosePlan').toUpperCase()}</Text>
                {planList.map((p: any) => {
                  const isCurrent = currentPlan?.code === p.code;
                  return (
                    <Card key={p.code} style={styles.planRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.planRowName}>{p.name}</Text>
                        <Text style={styles.planRowMeta} numberOfLines={2}>
                          {[p.tagline, p.max_members ? `≤${p.max_members} ${t('billingMembers')}` : '', Array.isArray(p.modules) ? `${p.modules.length} ${t('billingModules')}` : ''].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <Text style={styles.planPrice}>{p.price_monthly ? `${formatKes(Number(p.price_monthly))}/mo` : t('billingFree')}</Text>
                        {!isCurrent && (
                          <Pressable
                            style={({ pressed }) => [styles.chooseBtn, pressed && { opacity: 0.85 }]}
                            disabled={busyPlan === p.code}
                            onPress={() => void choosePlan(p.code)}
                            accessibilityRole="button"
                          >
                            <Text style={styles.chooseBtnText}>{busyPlan === p.code ? '…' : t('billingChoose')}</Text>
                          </Pressable>
                        )}
                        {isCurrent && <Text style={styles.currentTag}>{t('billingCurrent')}</Text>}
                      </View>
                    </Card>
                  );
                })}
              </>
            )}

            {/* Invoices history (officials) */}
            {canManage && invoiceList.length > 0 && (
              <>
                <Text style={styles.section}>{t('billingInvoices').toUpperCase()}</Text>
                {invoiceList.slice(0, 10).map((inv: any) => (
                  <Card key={inv._id} style={styles.invoiceRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.invoiceRowTitle}>{inv.plan_name || inv.plan_code}</Text>
                      <Text style={styles.invoiceRowSub}>
                        {[inv.number, inv.created_at ? String(inv.created_at).slice(0, 10) : ''].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={styles.invoiceRowAmt}>{formatKes(Number(inv.amount))}</Text>
                    <Text style={[styles.invoiceStatus, { color: inv.status === 'paid' ? '#15803D' : inv.status === 'open' ? '#B45309' : '#64748B' }]}>
                      {String(inv.status || '').toUpperCase()}
                    </Text>
                  </Card>
                ))}
              </>
            )}

            {canManage && currentPlan?.code !== 'free' && (
              <Pressable style={styles.freeLink} onPress={switchFree} accessibilityRole="button">
                <Text style={styles.freeLinkText}>{t('billingSwitchFree')}</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },
  planCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: c.mint },
  planName: { fontSize: 18, fontWeight: '900', color: c.ink },
  planMeta: { fontSize: 12, color: c.muted, marginTop: 3, textTransform: 'capitalize' },
  readOnly: { fontSize: 11, color: '#B45309', fontWeight: '700', marginTop: 4 },
  invoiceCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderColor: '#F59E0B' },
  invoiceTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  invoiceSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  payBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: c.green, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14,
  },
  payBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  section: { color: c.muted, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, marginTop: 10, marginBottom: 2 },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  planRowName: { fontSize: 15, fontWeight: '800', color: c.ink },
  planRowMeta: { fontSize: 11, color: c.muted, marginTop: 2 },
  planPrice: { fontSize: 14, fontWeight: '800', color: c.green },
  chooseBtn: {
    backgroundColor: c.green, borderRadius: 10, paddingVertical: 7, paddingHorizontal: 14,
  },
  chooseBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  currentTag: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase' },
  invoiceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  invoiceRowTitle: { fontSize: 13, fontWeight: '700', color: c.ink },
  invoiceRowSub: { fontSize: 10, color: c.muted, marginTop: 1 },
  invoiceRowAmt: { fontSize: 13, fontWeight: '800', color: c.ink },
  invoiceStatus: { fontSize: 10, fontWeight: '900' },
  freeLink: { alignItems: 'center', paddingVertical: 8 },
  freeLinkText: { fontSize: 12, fontWeight: '700', color: c.muted, textDecorationLine: 'underline' },
}));
