import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../api/client';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { useMyCoverage } from '../features/burial/hooks';
import { useMyObligations } from '../features/contributions/hooks';
import PaymentSheet, { type PaymentRequest } from '../features/payments/PaymentSheet';
import { formatKes, Screen, colors, themedSheet } from './ui';
import { AmountText, IconChip, ListGroup, ListRow, SectionHeader, type ChipTone } from './kit';
import EmptyState from './EmptyState';
import { SkeletonCard } from './Skeleton';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';
import { LinearGradient } from 'expo-linear-gradient';

const COVER_TONES: Record<string, { tone: ChipTone; key: string }> = {
  covered: { tone: 'green', key: 'coverCovered' },
  waiting_period: { tone: 'amber', key: 'coverWaiting' },
  at_risk: { tone: 'amber', key: 'coverAtRiskArrears' },
  out_of_good_standing: { tone: 'red', key: 'coverOutOfStanding' },
  lapsed: { tone: 'red', key: 'coverLapsed' },
};

function formatDueDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

/**
 * Burial-chama Money tab — mirrors the web "Welfare & Cover" section:
 * cover status, shared welfare fund, welfare dues & case levies, and the
 * burial shortcuts (contributions, payouts, cases, statement, reports, wallet).
 */
export default function BurialMoneyScreen() {
  const { t } = useI18n();
  const { activeWorkspace, isOfficial, isReadOnly } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const workspaceName = activeWorkspace?.name || '';

  const coverageQuery = useMyCoverage();
  const obligationsQuery = useMyObligations();

  // Shared welfare fund — officials only (finance.summary.view). Members get
  // a 403, so the query stays disabled for them and the card simply hides.
  const fundQuery = useQuery({
    queryKey: ['finance-summary', workspaceId],
    enabled: Boolean(workspaceId) && Boolean(isOfficial),
    queryFn: async () => unwrap<any>(await api.get(`/workspaces/${workspaceId}/finance/summary`)),
    staleTime: 60_000,
    retry: false,
  });

  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const [hidden, setHidden] = useState(false);

  const coverage = coverageQuery.data;
  const coverCfg = COVER_TONES[coverage?.status || ''] || { tone: 'amber' as ChipTone, key: 'coverUnavailable' };

  const fund = fundQuery.data;
  const fundBalance = Number(fund?.welfare_fund_balance ?? 0);
  const fundAvailable = Number(fund?.fund_available_for_cases ?? 0);
  const reserveFloor = Number(fund?.fund_reserve_floor ?? 0);

  // Welfare dues + case levies owed by this member (all contribution plans —
  // the same obligations the web contributions register shows).
  const dues = useMemo(() => {
    const list = Array.isArray(obligationsQuery.data) ? obligationsQuery.data : [];
    return list
      .map((ob: any) => {
        const plan = ob.__plan || {};
        const balance = Math.max(0, Number(ob.expected_amount ?? 0) - Number(ob.paid_amount ?? 0));
        return { ob, plan, balance };
      })
      .filter((d) => d.balance > 0)
      .sort((a, b) => String(a.ob.due_date || '9999').localeCompare(String(b.ob.due_date || '9999')));
  }, [obligationsQuery.data]);

  const totalDue = dues.reduce((sum, d) => sum + d.balance, 0);

  const payObligation = (d: (typeof dues)[number]) => {
    if (isReadOnly) return;
    setPayRequest({
      product: 'contribution',
      title: d.plan?.name || t('welfareDues'),
      workspaceId: String(workspaceId),
      ownerType: 'Chama',
      amount: d.balance,
      obligationId: String(d.ob._id || d.ob.id || ''),
      planId: d.plan?._id || d.plan?.id ? String(d.plan._id || d.plan.id) : undefined,
      accountReference: workspaceName || t('welfareDues'),
      transactionDescription: `Welfare payment for ${d.plan?.name || 'dues'}`,
    });
  };

  const refreshing = coverageQuery.isRefetching || obligationsQuery.isRefetching || fundQuery.isRefetching;
  const refetchAll = () => Promise.all([
    coverageQuery.refetch(), obligationsQuery.refetch(), fundQuery.refetch(),
  ]);

  const coverSubtitle = coverage?.status === 'waiting_period' && coverage?.days_remaining
    ? t('coverStartsIn', { days: coverage.days_remaining })
    : Number(coverage?.arrears_amount) > 0
      ? t('arrearsLine', { amount: formatKes(Number(coverage?.arrears_amount ?? 0)), months: coverage?.arrears_months ?? 0 })
      : coverage?.covered_since
        ? t('coveredSince', { date: new Date(coverage.covered_since).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) })
        : '';

  return (
    <>
      <Screen padBottom={false}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refetchAll(); }} tintColor={colors.green} />}
        >
          {/* Header — mirrors the web "Welfare & Cover" section title */}
          <View style={styles.topBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.pageTitle}>{t('welfareAndCover')}</Text>
              <Text style={styles.pageSub} numberOfLines={1}>{workspaceName}</Text>
            </View>
            <Pressable
              style={styles.statementsIconBtn}
              onPress={() => router.push('/statements' as any)}
              accessibilityRole="button"
              accessibilityLabel={t('viewStatements')}
            >
              <Ionicons name="document-text-outline" size={20} color="#0A3F22" />
            </Pressable>
          </View>

          {/* 1. My cover — the burial "wallet" hero */}
          <Pressable
            style={({ pressed }) => [styles.coverCardWrap, pressed && { opacity: 0.92 }]}
            onPress={() => router.push('/chama/my-cover' as any)}
            accessibilityRole="button"
          >
            <LinearGradient colors={['#0A3F22', '#0F7A2E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.coverCard}>
              <View style={styles.coverTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.coverLabel}>{t('myCover').toUpperCase()}</Text>
                  <Text style={styles.coverStatus}>
                    {coverageQuery.isLoading ? '…' : t(coverCfg.key)}
                  </Text>
                  {coverSubtitle ? <Text style={styles.coverSub} numberOfLines={2}>{coverSubtitle}</Text> : null}
                </View>
                <View style={styles.coverIconWrap}>
                  <Ionicons name="shield-checkmark" size={26} color="#fff" />
                </View>
              </View>
              <View style={styles.coverFoot}>
                <Text style={styles.coverFootText}>{t('myCover')} →</Text>
              </View>
            </LinearGradient>
          </Pressable>

          {/* 2. Welfare fund — officials see fund health; members don't */}
          {isOfficial && fundQuery.isSuccess && (
            <View style={styles.fundCard}>
              <View style={styles.fundTop}>
                <IconChip icon="heart" tone="green" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.fundLabel}>{t('welfareFund').toUpperCase()}</Text>
                  <AmountText value={fundBalance} hidden={hidden} style={styles.fundAmount} />
                </View>
                <Pressable onPress={() => setHidden((h) => !h)} accessibilityRole="button" accessibilityLabel={t('a11yToggleBalance')}>
                  <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={18} color="#4F6455" />
                </Pressable>
              </View>
              <Text style={styles.fundMeta}>
                {t('fundAvailableForCases', { amount: formatKes(fundAvailable) })}
                {reserveFloor > 0 ? ` · ${t('fundReserveFloor', { amount: formatKes(reserveFloor) })}` : ''}
              </Text>
            </View>
          )}

          {/* 3. Welfare dues & case levies owed */}
          <View>
            <SectionHeader
              title={t('welfareDues')}
              action={dues.length > 1 && !isReadOnly ? t('payAll') : undefined}
              onAction={dues.length > 1 && !isReadOnly ? () => router.push('/contribute' as any) : undefined}
            />
            {obligationsQuery.isLoading ? (
              <SkeletonCard />
            ) : dues.length === 0 ? (
              <EmptyState icon="checkmark-circle-outline" title={t('allPaidUp')} description={t('allPaidUpDesc')} />
            ) : (
              <>
                {totalDue > 0 && (
                  <View style={styles.duesTotalRow}>
                    <Text style={styles.duesTotalLabel}>{t('totalOutstanding')}</Text>
                    <Text style={styles.duesTotalValue}>{formatKes(totalDue)}</Text>
                  </View>
                )}
                <ListGroup>
                  {dues.slice(0, 5).map((d) => {
                    const due = formatDueDate(d.ob.due_date);
                    const overdue = d.ob.status === 'overdue';
                    return (
                      <ListRow
                        key={String(d.ob._id || d.ob.id)}
                        icon="cash-outline"
                        tone={overdue ? 'red' : 'amber'}
                        title={d.plan?.name || t('welfareDues')}
                        subtitle={`${formatKes(d.balance)}${due ? ` · ${t('duePrefix', { date: due })}` : ''}`}
                        trailing={
                          <Pressable
                            style={styles.payBtn}
                            disabled={isReadOnly}
                            onPress={() => payObligation(d)}
                            accessibilityRole="button"
                          >
                            <Text style={styles.payBtnText}>{t('actionPay')}</Text>
                          </Pressable>
                        }
                      />
                    );
                  })}
                </ListGroup>
                {dues.length > 5 && (
                  <Pressable onPress={() => router.push('/contributions' as any)} style={styles.moreLink}>
                    <Text style={styles.moreLinkText}>{t('viewAllContributions')}</Text>
                  </Pressable>
                )}
              </>
            )}
          </View>

          {/* 5. Burial shortcuts — same items as the web "Welfare & Cover" nav */}
          <View>
            <SectionHeader title={t('grpServices')} />
            <ListGroup>
              <ListRow icon="heart-outline" tone="green" title={t('welfareAndCover')} subtitle={t('welfareSub')} onPress={() => router.push('/chama/welfare-cover' as any)} />
              <ListRow icon="shield-checkmark-outline" tone="teal" title={t('myCover')} subtitle={t('myCoverSub')} onPress={() => router.push('/chama/my-cover' as any)} />
              <ListRow icon="cash-outline" tone="green" title={t('welfareContributions')} subtitle={t('welfareContributionsSub')} onPress={() => router.push('/contributions' as any)} />
              <ListRow icon="exit-outline" tone="teal" title={t('casePayouts')} subtitle={t('casePayoutsSub')} onPress={() => router.push('/chama/burial-cases?tab=payouts' as any)} />
              <ListRow icon="medical-outline" tone="red" title={t('burialCases')} subtitle={t('burialCasesSub')} onPress={() => router.push('/chama/burial-cases' as any)} />
              <ListRow icon="document-outline" tone="amber" title={t('myStatement')} subtitle={t('memberStmtSub')} onPress={() => router.push('/chama/member-statement' as any)} />
              <ListRow icon="stats-chart-outline" tone="green" title={t('reports')} subtitle={t('reportsSub')} onPress={() => router.push('/chama/reports' as any)} />
            </ListGroup>
          </View>
        </ScrollView>
      </Screen>

      <PaymentSheet request={payRequest} onClose={() => setPayRequest(null)} onDone={() => { setPayRequest(null); void obligationsQuery.refetch(); }} />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 18 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pageTitle: { fontSize: 24, fontWeight: '900', color: c.ink },
  pageSub: { fontSize: 13, color: c.muted, marginTop: 2 },
  statementsIconBtn: {
    width: 40, height: 40, borderRadius: 14,
    backgroundColor: c.white, borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
  coverCardWrap: { borderRadius: 22, overflow: 'hidden' },
  coverCard: { padding: 18, gap: 14 },
  coverTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  coverLabel: { fontSize: 11, fontWeight: '800', color: 'rgba(255,255,255,0.75)', letterSpacing: 1.2 },
  coverStatus: { fontSize: 22, fontWeight: '900', color: '#fff', marginTop: 4 },
  coverSub: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 6, lineHeight: 17 },
  coverIconWrap: {
    width: 48, height: 48, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center',
  },
  coverFoot: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)', paddingTop: 10 },
  coverFootText: { fontSize: 12, fontWeight: '800', color: '#fff' },
  fundCard: {
    backgroundColor: c.white, borderRadius: 18, borderWidth: 1, borderColor: c.line,
    padding: 16, gap: 10,
  },
  fundTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fundLabel: { fontSize: 10, fontWeight: '800', color: c.muted, letterSpacing: 0.8 },
  fundAmount: { fontSize: 24, fontWeight: '900', color: c.ink, marginTop: 2 },
  fundMeta: { fontSize: 12, color: c.muted, lineHeight: 17 },
  duesTotalRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 4, paddingVertical: 6,
  },
  duesTotalLabel: { fontSize: 12, fontWeight: '700', color: c.muted },
  duesTotalValue: { fontSize: 14, fontWeight: '900', color: c.red },
  payBtn: {
    backgroundColor: colors.green, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 7,
  },
  payBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  moreLink: { alignItems: 'center', paddingVertical: 10 },
  moreLinkText: { color: colors.green, fontSize: 13, fontWeight: '800' },
}));
