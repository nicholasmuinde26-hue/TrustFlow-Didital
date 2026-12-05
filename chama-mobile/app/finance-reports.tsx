import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import { useFinanceReport } from '../src/features/reports/hooks';
import type { ReportType } from '../src/features/reports/api';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useI18n } from '../src/i18n/LanguageContext';
import { I18nKey } from '../src/constants/i18n';
import { ThemeTokens } from '../src/theme/tokens';

const REPORTS: { key: ReportType; labelKey: I18nKey }[] = [
  { key: 'TRIAL_BALANCE', labelKey: 'rptTrialBalance' },
  { key: 'INCOME_STATEMENT', labelKey: 'rptIncomeStatement' },
  { key: 'BALANCE_SHEET', labelKey: 'rptBalanceSheet' },
  { key: 'CASH_FLOW', labelKey: 'rptCashFlow' },
];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function monthStart(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export default function FinanceReportsScreen() {
  const { t } = useI18n();
  const { isOfficial } = useWorkspace();
  const [reportType, setReportType] = useState<ReportType>('TRIAL_BALANCE');
  const [asAt, setAsAt] = useState(today());
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());

  const needsRange = reportType === 'INCOME_STATEMENT';
  const query = useMemo(
    () => ({
      reportType,
      scope: 'chama' as const,
      ...(needsRange ? { from, to } : { asAtDate: asAt }),
    }),
    [reportType, needsRange, from, to, asAt]
  );
  const { data, isLoading, isRefetching, refetch, isError } = useFinanceReport(query);

  const report: any = data || {};

  return (
    <Screen>
      <ScreenHeader title={t('financeReports')} subtitle={t('financeReportsSub')} />

      {!isOfficial && (
        <View style={styles.notice}>
          <Ionicons name="lock-closed-outline" size={14} color="#B45309" />
          <Text style={styles.noticeText}>{t('reportsOfficialOnly')}</Text>
        </View>
      )}

      <View style={styles.typeRow}>
        {REPORTS.map((r) => (
          <Pressable
            key={r.key}
            style={[styles.typeChip, reportType === r.key && styles.typeChipActive]}
            onPress={() => setReportType(r.key)}
            accessibilityRole="button"
          >
            <Text style={[styles.typeChipText, reportType === r.key && styles.typeChipTextActive]} numberOfLines={1}>
              {t(r.labelKey)}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.dateRow}>
        {needsRange ? (
          <>
            <DateField label={t('fromLabel')} value={from} onChange={setFrom} />
            <DateField label={t('toLabel')} value={to} onChange={setTo} />
          </>
        ) : (
          <DateField label={t('asAtLabel')} value={asAt} onChange={setAsAt} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.green} />
        }
      >
        {isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void refetch()} />
        ) : (
          <>
            {reportType === 'TRIAL_BALANCE' && <TrialBalance data={report} />}
            {reportType === 'BALANCE_SHEET' && <BalanceSheet data={report} />}
            {reportType === 'INCOME_STATEMENT' && <IncomeStatement data={report} />}
            {reportType === 'CASH_FLOW' && <CashFlow data={report} />}
            {report?.warnings?.length > 0 && (
              <View style={styles.warnBox}>
                {report.warnings.map((w: string, i: number) => (
                  <Text key={i} style={styles.warnText}>• {w}</Text>
                ))}
              </View>
            )}
            {report?.integrity && (
              <Text style={styles.integrity}>
                {report.integrity.balanced === false ? '⚠ ' : ''}{t('reportIntegrity', { status: report.integrity.balanced === false ? t('outOfBalance') : t('balanced') })}
              </Text>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.dateLabel}>{label}</Text>
      <TextInput
        style={styles.dateInput}
        value={value}
        onChangeText={onChange}
        placeholder="YYYY-MM-DD"
        placeholderTextColor="#98a8a0"
        keyboardType="numbers-and-punctuation"
      />
    </View>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

function MoneyRow({ label, value, bold, indent }: { label: string; value: any; bold?: boolean; indent?: boolean }) {
  const n = Number(value || 0);
  return (
    <View style={[styles.moneyRow, indent && { paddingLeft: 14 }]}>
      <Text style={[styles.moneyLabel, bold && styles.moneyBold]} numberOfLines={2}>{label}</Text>
      <Text style={[styles.moneyValue, bold && styles.moneyBold]}>{formatKes(n)}</Text>
    </View>
  );
}

function TrialBalance({ data }: { data: any }) {
  const { t } = useI18n();
  const items = data?.items || [];
  if (!items.length) return <EmptyState icon="scale-outline" title={t('rptEmpty')} description={t('rptEmptyDesc')} />;
  return (
    <Card style={styles.card}>
      <SectionTitle>{t('rptTrialBalance')}</SectionTitle>
      <View style={styles.tableHead}>
        <Text style={[styles.th, { flex: 2 }]}>{t('accountLabel')}</Text>
        <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>{t('debitLabel')}</Text>
        <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>{t('creditLabel')}</Text>
      </View>
      {items.map((item: any, i: number) => (
        <View key={i} style={[styles.tRow, i < items.length - 1 && styles.tRowBorder]}>
          <View style={{ flex: 2 }}>
            <Text style={styles.tAccount}>{item.account}</Text>
            {item.account_code ? <Text style={styles.tCode}>{item.account_code}</Text> : null}
          </View>
          <Text style={[styles.tAmt, { flex: 1, textAlign: 'right' }]}>{Number(item.debit) ? formatKes(item.debit) : '—'}</Text>
          <Text style={[styles.tAmt, { flex: 1, textAlign: 'right' }]}>{Number(item.credit) ? formatKes(item.credit) : '—'}</Text>
        </View>
      ))}
      <View style={styles.tTotal}>
        <Text style={styles.tTotalLabel}>{t('totalLabel')}</Text>
        <Text style={styles.tAmt}>{formatKes(data?.totalDebit)}</Text>
        <Text style={styles.tAmt}>{formatKes(data?.totalCredit)}</Text>
      </View>
      {data?.difference ? <MoneyRow label={t('differenceLabel')} value={data.difference} bold /> : null}
    </Card>
  );
}

function BalanceSheet({ data }: { data: any }) {
  const { t } = useI18n();
  return (
    <Card style={styles.card}>
      <SectionTitle>{t('assetsLabel')}</SectionTitle>
      <MoneyRow label={t('cashBankLabel')} value={data?.cashBank} />
      <MoneyRow label={t('receivablesLabel')} value={data?.receivables} />
      {(data?.otherAssetLines || []).map((l: any, i: number) => (
        <MoneyRow key={i} label={l.account} value={l.balance} indent />
      ))}
      <MoneyRow label={t('otherAssetsLabel')} value={data?.otherAssets} />
      <MoneyRow label={t('totalAssetsLabel')} value={data?.totalAssets} bold />

      <SectionTitle>{t('fundsLabel')}</SectionTitle>
      {(data?.memberFundLines || []).map((l: any, i: number) => (
        <MoneyRow key={i} label={l.account} value={l.balance} indent />
      ))}
      <MoneyRow label={t('memberFundsLabel')} value={data?.memberFunds} />
      <MoneyRow label={t('surplusLabel')} value={data?.accumulatedSurplus} />
      <MoneyRow label={t('totalFundsLabel')} value={data?.totalFunds} bold />

      <SectionTitle>{t('liabilitiesLabel')}</SectionTitle>
      {(data?.liabilityLines || []).map((l: any, i: number) => (
        <MoneyRow key={i} label={l.account} value={l.balance} indent />
      ))}
      <MoneyRow label={t('totalLiabilitiesLabel')} value={data?.totalLiabilities} bold />
      <MoneyRow label={t('totalLiabFundsLabel')} value={data?.totalLiabilitiesAndFunds} bold />
    </Card>
  );
}

function IncomeStatement({ data }: { data: any }) {
  const { t } = useI18n();
  const totals: [string, any][] = [
    [t('contributionsLabel'), data?.contributions],
    [t('finesLabel'), data?.fines],
    [t('feesLabel'), data?.fees],
    [t('otherIncomeLabel'), data?.otherIncome],
    [t('totalIncomeLabel'), data?.totalIncome],
    [t('mgrPayoutsLabel'), data?.mgrPayouts],
    [t('adminCostsLabel'), data?.adminCosts],
    [t('totalExpensesLabel'), data?.totalExpenses],
    [t('surplusLabel'), data?.surplus],
  ];
  return (
    <Card style={styles.card}>
      <SectionTitle>{t('rptIncomeStatement')}</SectionTitle>
      {totals.map(([label, value], i) => (
        <MoneyRow key={i} label={label} value={value} bold={i === 4 || i === 7 || i === 8} />
      ))}
      {(data?.memberMoneyMovements || data?.member_movements) ? (
        <Text style={styles.note}>{t('memberMoneyNote')}</Text>
      ) : null}
    </Card>
  );
}

function CashFlow({ data }: { data: any }) {
  const { t } = useI18n();
  const groups = [...(data?.cashInGroups || data?.inflows || []), ...(data?.cashOutGroups || data?.outflows || [])];
  const lines = data?.lines || data?.movements || [];
  return (
    <Card style={styles.card}>
      <SectionTitle>{t('rptCashFlow')}</SectionTitle>
      <MoneyRow label={t('openingBalanceLabel')} value={data?.openingBalance ?? data?.opening_balance} />
      {(lines.length ? lines : groups).map((l: any, i: number) => (
        <MoneyRow key={i} label={l.type || l.label || l.group} value={l.amount} indent />
      ))}
      <MoneyRow label={t('netMovementLabel')} value={data?.netMovement ?? data?.net_movement ?? data?.netCashMovement} bold />
      <MoneyRow label={t('closingBalanceLabel')} value={data?.closingBalance ?? data?.closing_balance} bold />
      {data?.reconciles === false && <Text style={styles.warnInline}>⚠ {t('cashFlowMismatch')}</Text>}
    </Card>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 10,
    backgroundColor: '#FFF4E0', borderRadius: 10, padding: 10,
  },
  noticeText: { color: '#B45309', fontSize: 12, fontWeight: '700', flex: 1 },
  typeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 10, flexWrap: 'wrap' },
  typeChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  typeChipActive: { borderColor: c.green, backgroundColor: c.mint },
  typeChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  typeChipTextActive: { color: c.green },
  dateRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginBottom: 12 },
  dateLabel: { color: c.muted, fontSize: 11, fontWeight: '800', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.6 },
  dateInput: {
    borderWidth: 1, borderColor: c.line, borderRadius: 10, backgroundColor: c.white,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: c.ink,
  },
  content: { padding: 16, paddingTop: 0, paddingBottom: 40, gap: 10 },
  card: { padding: 14, gap: 4 },
  sectionTitle: { color: c.green, fontSize: 12, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 12, marginBottom: 4 },
  moneyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 5 },
  moneyLabel: { color: c.ink, fontSize: 13, flex: 1 },
  moneyValue: { color: c.ink, fontSize: 13, fontWeight: '700' },
  moneyBold: { fontWeight: '900' },
  tableHead: {
    flexDirection: 'row', gap: 8, paddingVertical: 8, marginTop: 8,
    borderBottomWidth: 1, borderBottomColor: c.line,
  },
  th: { fontSize: 10, fontWeight: '800', color: c.green, textTransform: 'uppercase', letterSpacing: 0.5 },
  tRow: { flexDirection: 'row', gap: 8, paddingVertical: 8, alignItems: 'center' },
  tRowBorder: { borderBottomWidth: 1, borderBottomColor: c.line },
  tAccount: { fontSize: 13, fontWeight: '700', color: c.ink },
  tCode: { fontSize: 10, color: c.muted, marginTop: 1 },
  tAmt: { fontSize: 12, fontWeight: '700', color: c.ink },
  tTotal: {
    flexDirection: 'row', gap: 8, paddingVertical: 10, marginTop: 6,
    borderTopWidth: 1.5, borderTopColor: c.green, alignItems: 'center',
  },
  tTotalLabel: { flex: 2, fontSize: 13, fontWeight: '900', color: c.green },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  groupTitle: { fontSize: 13, fontWeight: '800', color: c.ink, textTransform: 'capitalize' },
  groupTotal: { fontSize: 13, fontWeight: '800', color: c.green },
  warnBox: { backgroundColor: '#FFF4E0', borderRadius: 10, padding: 10, marginTop: 8 },
  warnText: { color: '#B45309', fontSize: 12, fontWeight: '600' },
  warnInline: { color: '#B45309', fontSize: 12, fontWeight: '700', marginTop: 8 },
  integrity: { color: c.muted, fontSize: 11, textAlign: 'center', marginTop: 10 },
  note: { color: c.muted, fontSize: 11, fontStyle: 'italic', marginTop: 8 },
}));
