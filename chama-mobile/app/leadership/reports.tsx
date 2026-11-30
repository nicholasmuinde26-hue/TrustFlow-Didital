import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useFinanceReport } from '@/src/features/reports/hooks';
import type { ReportQuery, ReportType } from '@/src/features/reports/api';
import {
  DeskScreen,
  EmptyNote,
  Field,
  money,
  Pill,
  SectionLabel,
  fmtDate,
} from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { I18nKey } from '@/src/constants/i18n';
import { ThemeTokens } from '@/src/theme/tokens';

type PeriodKey = 'month' | 'lastMonth' | 'year' | 'all' | 'custom';

const REPORT_TYPES: { key: ReportType; labelKey: I18nKey }[] = [
  { key: 'INCOME_STATEMENT', labelKey: 'repIncome' },
  { key: 'BALANCE_SHEET', labelKey: 'repBalanceSheet' },
  { key: 'CASH_FLOW', labelKey: 'repCashFlow' },
  { key: 'RECEIPTS_PAYMENTS', labelKey: 'repReceipts' },
  { key: 'TRIAL_BALANCE', labelKey: 'repTrialBalance' },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

function periodRange(key: PeriodKey, customFrom: string, customTo: string): { from?: string; to?: string } {
  const now = new Date();
  const today = iso(now);
  if (key === 'month') {
    return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
  }
  if (key === 'lastMonth') {
    return {
      from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: iso(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
  }
  if (key === 'year') return { from: iso(new Date(now.getFullYear(), 0, 1)), to: today };
  if (key === 'custom') {
    return {
      from: /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : undefined,
      to: /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : undefined,
    };
  }
  return { to: today };
}

const PERIODS: { key: PeriodKey; labelKey: I18nKey }[] = [
  { key: 'month', labelKey: 'repThisMonth' },
  { key: 'lastMonth', labelKey: 'repLastMonth' },
  { key: 'year', labelKey: 'repThisYear' },
  { key: 'all', labelKey: 'repAllTime' },
  { key: 'custom', labelKey: 'repCustom' },
];

function Line({ label, amount, strong, negative }: { label: string; amount: number; strong?: boolean; negative?: boolean }) {
  return (
    <View style={styles.lineRow}>
      <Text style={[styles.lineLabel, strong && { fontWeight: '900', color: colors.ink }]} numberOfLines={1}>{label}</Text>
      <Text style={[styles.lineAmount, strong && { fontWeight: '900' }, negative && amount > 0 && { color: colors.red }]}>
        {money(amount)}
      </Text>
    </View>
  );
}

function GroupBlock({ title, groups, tone }: { title: string; groups: any[]; tone: 'in' | 'out' }) {
  if (!groups?.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.groupTitle}>{title}</Text>
      {groups.map((g: any, i: number) => (
        <View key={i} style={styles.groupCard}>
          <View style={styles.lineRow}>
            <Text style={styles.groupName} numberOfLines={1}>{g.group}</Text>
            <Text style={[styles.lineAmount, { fontWeight: '800' }, tone === 'out' && { color: colors.red }]}>{money(g.total)}</Text>
          </View>
          {(g.lines || []).slice(0, 6).map((l: any, j: number) => (
            <View key={j} style={styles.subLineRow}>
              <Text style={styles.subLineLabel} numberOfLines={1}>{l.label}</Text>
              <Text style={styles.subLineAmount}>{money(l.amount)}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export default function LeadershipReportsScreen() {
  const { t } = useI18n();
  const [reportType, setReportType] = useState<ReportType>('INCOME_STATEMENT');
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const range = useMemo(() => periodRange(period, customFrom, customTo), [period, customFrom, customTo]);
  const query: ReportQuery | null = useMemo(
    () => ({ reportType, ...range }),
    [reportType, range]
  );
  const reportQuery = useFinanceReport(query);
  const data: any = reportQuery.data || {};

  const pickType = (key: ReportType) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setReportType(key);
  };
  const pickPeriod = (key: PeriodKey) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setPeriod(key);
  };

  return (
    <DeskScreen
      title={t('booksReports')}
      subtitle={t('repSubtitle')}
      refreshing={reportQuery.isRefetching}
      onRefresh={() => reportQuery.refetch()}
    >
      {/* Report type */}
      <View style={styles.chipWrap}>
        {REPORT_TYPES.map((rt) => {
          const active = rt.key === reportType;
          return (
            <Pressable key={rt.key} style={[styles.chip, active && styles.chipOn]} onPress={() => pickType(rt.key)}>
              <Text style={[styles.chipText, active && { color: '#fff' }]}>{t(rt.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Period */}
      <View style={styles.chipWrap}>
        {PERIODS.map((p) => {
          const active = p.key === period;
          return (
            <Pressable key={p.key} style={[styles.chip, active && styles.chipOn]} onPress={() => pickPeriod(p.key)}>
              <Text style={[styles.chipText, active && { color: '#fff' }]}>{t(p.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>

      {period === 'custom' && (
        <Card style={styles.customCard}>
          <View style={styles.customRow}>
            <View style={{ flex: 1 }}>
              <Field label={t('repFrom')} value={customFrom} onChangeText={setCustomFrom} placeholder="YYYY-MM-DD" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label={t('repTo')} value={customTo} onChangeText={setCustomTo} placeholder="YYYY-MM-DD" />
            </View>
          </View>
        </Card>
      )}

      <View style={styles.periodNoteRow}>
        <Ionicons name="calendar-outline" size={13} color={colors.muted} />
        <Text style={styles.periodNote}>
          {reportType === 'BALANCE_SHEET' || reportType === 'TRIAL_BALANCE'
            ? t('repAsAt', { date: fmtDate(data.period?.to || range.to) })
            : t('repBetween', { from: fmtDate(data.period?.from || range.from), to: fmtDate(data.period?.to || range.to) })}
        </Text>
      </View>

      {reportQuery.isLoading ? (
        <EmptyNote text={t('loadingEllipsis')} />
      ) : reportQuery.isError ? (
        <EmptyNote text={t('repLoadFailed')} />
      ) : (
        <>
          {reportType === 'INCOME_STATEMENT' && <IncomeStatement data={data} />}
          {reportType === 'BALANCE_SHEET' && <BalanceSheet data={data} />}
          {reportType === 'CASH_FLOW' && <CashFlow data={data} />}
          {reportType === 'RECEIPTS_PAYMENTS' && <ReceiptsPayments data={data} />}
          {reportType === 'TRIAL_BALANCE' && <TrialBalance data={data} />}
        </>
      )}
    </DeskScreen>
  );
}

function IncomeStatement({ data }: { data: any }) {
  const { t } = useI18n();
  const surplus = Number(data.surplus || 0);
  return (
    <View style={{ gap: 12 }}>
      <Card style={styles.heroCard}>
        <Text style={styles.heroLabel}>{t('repSurplus')}</Text>
        <Text style={[styles.heroValue, { color: surplus >= 0 ? colors.green : colors.red }]}>{money(surplus)}</Text>
        <Text style={styles.heroSub}>{t('repIncomeMinusExpenses')}</Text>
      </Card>

      <Card style={{ gap: 4 }}>
        <SectionLabel>{t('repIncome')}</SectionLabel>
        <Line label={t('repContributions')} amount={Number(data.contributions || 0)} />
        <Line label={t('repFines')} amount={Number(data.fines || 0)} />
        <Line label={t('repFees')} amount={Number(data.fees || 0)} />
        <Line label={t('repOtherIncome')} amount={Number(data.otherIncome || 0)} />
        <Line label={t('repTotalIncome')} amount={Number(data.totalIncome || 0)} strong />
      </Card>

      <Card style={{ gap: 4 }}>
        <SectionLabel>{t('repExpenses')}</SectionLabel>
        <Line label={t('repMgrPayouts')} amount={Number(data.mgrPayouts || 0)} />
        <Line label={t('repAdminCosts')} amount={Number(data.adminCosts || 0)} />
        <Line label={t('repTotalExpenses')} amount={Number(data.totalExpenses || 0)} strong />
      </Card>

      {(data.incomeLines || []).length > 0 && (
        <Card style={{ gap: 2 }}>
          <SectionLabel>{t('repIncomeLines')}</SectionLabel>
          {data.incomeLines.slice(0, 10).map((l: any, i: number) => (
            <Line key={i} label={l.account} amount={Number(l.amount || 0)} />
          ))}
        </Card>
      )}
      {(data.expenseLines || []).length > 0 && (
        <Card style={{ gap: 2 }}>
          <SectionLabel>{t('repExpenseLines')}</SectionLabel>
          {data.expenseLines.slice(0, 10).map((l: any, i: number) => (
            <Line key={i} label={l.account} amount={Number(l.amount || 0)} negative />
          ))}
        </Card>
      )}

      {(data.memberFundMovements?.withdrawals > 0 || data.memberFundMovements?.shareOuts > 0) && (
        <Card style={styles.noteCard}>
          <Ionicons name="information-circle-outline" size={15} color={colors.muted} />
          <Text style={styles.noteText}>
            {t('repMemberMovements', {
              withdrawals: money(data.memberFundMovements.withdrawals || 0),
              shareouts: money(data.memberFundMovements.shareOuts || 0),
            })}
          </Text>
        </Card>
      )}
    </View>
  );
}

function BalanceSheet({ data }: { data: any }) {
  const { t } = useI18n();
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 4 }}>
        <View style={styles.sectionHeadRow}>
          <SectionLabel>{t('repAssets')}</SectionLabel>
          {data.balanced ? <Pill label={t('repBalanced')} tone="green" /> : <Pill label={t('repOutOfBalance')} tone="red" />}
        </View>
        <Line label={t('repCashBank')} amount={Number(data.cashBank || 0)} />
        <Line label={t('repReceivables')} amount={Number(data.receivables || 0)} />
        <Line label={t('repOtherAssets')} amount={Number(data.otherAssets || 0)} />
        <Line label={t('repTotalAssets')} amount={Number(data.totalAssets || 0)} strong />
      </Card>

      <Card style={{ gap: 4 }}>
        <SectionLabel>{t('repFunds')}</SectionLabel>
        <Line label={t('repLiabilities')} amount={Number(data.totalLiabilities || 0)} />
        <Line label={t('repMemberFunds')} amount={Number(data.memberFunds || 0)} />
        <Line label={t('repSurplus')} amount={Number(data.accumulatedSurplus || 0)} />
        <Line label={t('repTotalFunds')} amount={Number(data.totalFunds || 0)} strong />
        <Line label={t('repLiabPlusFunds')} amount={Number(data.totalLiabilitiesAndFunds || 0)} strong />
      </Card>

      {(data.memberFundLines || []).length > 0 && (
        <Card style={{ gap: 2 }}>
          <SectionLabel>{t('repMemberFundLines')}</SectionLabel>
          {data.memberFundLines.slice(0, 12).map((l: any, i: number) => (
            <Line key={i} label={l.account} amount={Number(l.balance || 0)} />
          ))}
        </Card>
      )}
      {(data.liabilityLines || []).length > 0 && (
        <Card style={{ gap: 2 }}>
          <SectionLabel>{t('repLiabilityLines')}</SectionLabel>
          {data.liabilityLines.slice(0, 12).map((l: any, i: number) => (
            <Line key={i} label={l.account} amount={Number(l.balance || 0)} />
          ))}
        </Card>
      )}
    </View>
  );
}

function CashFlow({ data }: { data: any }) {
  const { t } = useI18n();
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 4 }}>
        <Line label={t('repOpeningCash')} amount={Number(data.openingBalance || 0)} />
        <Line label={t('repCashIn')} amount={Number(data.cashIn || 0)} />
        <Line label={t('repCashOut')} amount={Number(data.cashOut || 0)} negative />
        <Line label={t('repNetMovement')} amount={Number(data.netCashMovement || 0)} strong />
        <Line label={t('repClosingCash')} amount={Number(data.closingBalance || 0)} strong />
      </Card>
      {(data.lines || []).length > 0 && (
        <Card style={{ gap: 2 }}>
          <SectionLabel>{t('repCashLines')}</SectionLabel>
          {data.lines.slice(0, 15).map((l: any, i: number) => (
            <Line key={i} label={l.type?.replace(/_/g, ' ') || '—'} amount={Number(l.amount || 0)} negative={l.amount < 0} />
          ))}
        </Card>
      )}
    </View>
  );
}

function ReceiptsPayments({ data }: { data: any }) {
  const { t } = useI18n();
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 4 }}>
        <Line label={t('repOpeningCash')} amount={Number(data.openingBalance || 0)} />
        <Line label={t('repTotalReceipts')} amount={Number(data.totalReceipts || 0)} strong />
        <Line label={t('repTotalPayments')} amount={Number(data.totalPayments || 0)} strong negative />
        <Line label={t('repNetMovement')} amount={Number(data.netMovement || 0)} strong />
        <View style={styles.lineRow}>
          <Text style={[styles.lineLabel, { fontWeight: '900' }]}>{t('repClosingCash')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {data.reconciles === false && <Pill label={t('repNotReconciled')} tone="red" />}
            <Text style={[styles.lineAmount, { fontWeight: '900' }]}>{money(data.closingBalance || 0)}</Text>
          </View>
        </View>
      </Card>
      <GroupBlock title={t('repReceipts')} groups={data.receipts} tone="in" />
      <GroupBlock title={t('repPayments')} groups={data.payments} tone="out" />
    </View>
  );
}

function TrialBalance({ data }: { data: any }) {
  const { t } = useI18n();
  const items: any[] = Array.isArray(data.items) ? data.items : [];
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 4 }}>
        <View style={styles.sectionHeadRow}>
          <Text style={styles.tbHead}>{t('repAccount')}</Text>
          <Text style={styles.tbHeadRight}>{t('repDebit')}</Text>
          <Text style={styles.tbHeadRight}>{t('repCredit')}</Text>
        </View>
        {items.slice(0, 60).map((it: any, i: number) => (
          <View key={i} style={styles.tbRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.tbAccount} numberOfLines={1}>{it.account}</Text>
              {it.account_code ? <Text style={styles.tbCode}>{it.account_code}</Text> : null}
            </View>
            <Text style={styles.tbNum}>{it.debit ? money(it.debit) : ''}</Text>
            <Text style={styles.tbNum}>{it.credit ? money(it.credit) : ''}</Text>
          </View>
        ))}
        {items.length > 60 && <Text style={styles.tbMore}>{t('repMoreRows', { count: items.length - 60 })}</Text>}
        <View style={[styles.tbRow, styles.tbTotalRow]}>
          <Text style={styles.tbTotalLabel}>{t('repTotals')}</Text>
          <Text style={styles.tbNum}>{money(data.totalDebit || 0)}</Text>
          <Text style={styles.tbNum}>{money(data.totalCredit || 0)}</Text>
        </View>
        <View style={styles.sectionHeadRow}>
          {data.balanced ? <Pill label={t('repBalanced')} tone="green" /> : <Pill label={t('repOutOfBalance')} tone="red" />}
          {data.fullyBalanced === false && <Pill label={t('repLedgerMismatch')} tone="amber" />}
        </View>
        {(data.warnings || []).slice(0, 3).map((w: string, i: number) => (
          <View key={i} style={styles.warnRow}>
            <Ionicons name="warning-outline" size={13} color={colors.orange} />
            <Text style={styles.warnText}>{w}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  chipOn: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 12, fontWeight: '800', color: c.ink },
  customCard: { gap: 8 },
  customRow: { flexDirection: 'row', gap: 10 },
  periodNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  periodNote: { fontSize: 11, color: c.muted, fontWeight: '600' },
  heroCard: { alignItems: 'center', gap: 4, paddingVertical: 22 },
  heroLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 1 },
  heroValue: { fontSize: 30, fontWeight: '900' },
  heroSub: { fontSize: 11, color: c.muted },
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  lineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 3 },
  lineLabel: { fontSize: 13, color: c.muted, flex: 1 },
  lineAmount: { fontSize: 13, fontWeight: '700', color: c.ink },
  groupTitle: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  groupCard: { backgroundColor: c.paper, borderRadius: 12, padding: 10, gap: 2 },
  groupName: { fontSize: 13, fontWeight: '800', color: c.ink, flex: 1 },
  subLineRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingLeft: 8 },
  subLineLabel: { fontSize: 11, color: c.muted, flex: 1 },
  subLineAmount: { fontSize: 11, fontWeight: '700', color: c.ink },
  noteCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: c.paper },
  noteText: { flex: 1, fontSize: 11, color: c.muted, lineHeight: 16 },
  tbHead: { fontSize: 10, fontWeight: '800', color: c.muted, textTransform: 'uppercase', flex: 1 },
  tbHeadRight: { fontSize: 10, fontWeight: '800', color: c.muted, textTransform: 'uppercase', width: 90, textAlign: 'right' },
  tbRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: c.line },
  tbAccount: { fontSize: 12, fontWeight: '700', color: c.ink },
  tbCode: { fontSize: 9, color: c.muted },
  tbNum: { fontSize: 11, fontWeight: '700', color: c.ink, width: 90, textAlign: 'right' },
  tbTotalRow: { borderBottomWidth: 0, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 },
  tbTotalLabel: { flex: 1, fontSize: 12, fontWeight: '900', color: c.ink },
  tbMore: { fontSize: 11, color: c.muted, textAlign: 'center', paddingVertical: 6 },
  warnRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  warnText: { flex: 1, fontSize: 11, color: colors.orange, lineHeight: 15 },
}));
