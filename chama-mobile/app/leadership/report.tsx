import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, EmptyNote, Field, Pill, SectionLabel, money, fmtDate } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

// Treasurer reconciliation: assessed vs collected vs outstanding vs waived
// vs reversed, per plan and per member, for a chosen window.
export default function LeadershipReportScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [planId, setPlanId] = useState<string | null>(null);
  const [useFy, setUseFy] = useState(true);

  const overviewQuery = useQuery({
    queryKey: ['leadership-cal-overview', workspaceId, null],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.getCalendarOverview(workspaceId!),
    staleTime: 120_000,
  });
  const fy = overviewQuery.data?.financial_year;

  const params: Record<string, any> = {};
  if (useFy && fy?.id) params.year = fy.id;
  else {
    if (from) params.from = from;
    if (to) params.to = to;
  }
  if (planId) params.planId = planId;

  const reportQuery = useQuery({
    queryKey: ['leadership-ob-report', workspaceId, params],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.getObligationsReport(workspaceId!, params),
  });

  const report = reportQuery.data;
  const totals = report?.totals || {};
  const plans: any[] = report?.plans || [];
  const members: any[] = report?.members || [];
  const payments: any[] = report?.payments || [];
  const allPlans: any[] = overviewQuery.data?.plans || [];

  return (
    <DeskScreen
      title={t('obligationsReport')}
      subtitle={report?.window?.label}
      refreshing={reportQuery.isRefetching}
      onRefresh={() => reportQuery.refetch()}
    >
      {/* Window controls */}
      <Card style={{ gap: 10 }}>
        <View style={styles.chipWrap}>
          <Pressable style={[styles.chip, useFy && styles.chipActive]} onPress={() => setUseFy(true)}>
            <Text style={[styles.chipText, useFy && styles.chipTextActive]}>{t('thisFinancialYear')}</Text>
          </Pressable>
          <Pressable style={[styles.chip, !useFy && styles.chipActive]} onPress={() => setUseFy(false)}>
            <Text style={[styles.chipText, !useFy && styles.chipTextActive]}>{t('customRange')}</Text>
          </Pressable>
        </View>
        {!useFy && (
          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}><Field label={t('from')} value={from} onChangeText={setFrom} placeholder="YYYY-MM-DD" /></View>
            <View style={{ flex: 1 }}><Field label={t('to')} value={to} onChangeText={setTo} placeholder="YYYY-MM-DD" /></View>
          </View>
        )}
        {allPlans.length > 0 && (
          <>
            <Text style={styles.fieldLabel}>{t('contributionFilter')}</Text>
            <View style={styles.chipWrap}>
              <Pressable style={[styles.chip, !planId && styles.chipActive]} onPress={() => setPlanId(null)}>
                <Text style={[styles.chipText, !planId && styles.chipTextActive]}>{t('all')}</Text>
              </Pressable>
              {allPlans.map((p: any) => (
                <Pressable key={p.id} style={[styles.chip, planId === p.id && styles.chipActive]} onPress={() => setPlanId(p.id)}>
                  <Text style={[styles.chipText, planId === p.id && styles.chipTextActive]} numberOfLines={1}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </Card>

      {reportQuery.isLoading && <EmptyNote text={t('loading')} />}
      {reportQuery.isError && <EmptyNote text={t('reportFailed')} />}

      {report && (
        <>
          {/* Totals */}
          <SectionLabel>{t('totals')}</SectionLabel>
          <Card>
            <View style={styles.totalsGrid}>
              {[
                [t('assessed'), totals.assessed, colors.ink],
                [t('collected'), totals.collected, colors.green],
                [t('outstanding'), totals.outstanding, totals.outstanding > 0 ? colors.red : colors.ink],
                [t('waived'), totals.waived, colors.muted],
                [t('reversed'), totals.reversed, colors.orange],
                [t('openDisputes'), totals.open_disputes, totals.open_disputes > 0 ? colors.orange : colors.ink],
              ].map(([label, val, color]) => (
                <View key={label as string} style={styles.totalCell}>
                  <Text style={[styles.totalNum, { color: color as string }]} numberOfLines={1}>{money(val as number)}</Text>
                  <Text style={styles.totalLabel}>{label as string}</Text>
                </View>
              ))}
            </View>
          </Card>

          {/* Per plan */}
          <SectionLabel>{t('byContribution', { count: plans.length })}</SectionLabel>
          {plans.length === 0 && <EmptyNote text={t('noReportData')} />}
          {plans.map((p) => (
            <Card key={p.plan_id} style={{ gap: 4 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemName} numberOfLines={1}>{p.name}</Text>
                {p.open_disputes > 0 && <Pill label={`${p.open_disputes} ${t('disputesLower')}`} tone="amber" />}
              </View>
              <View style={styles.miniGrid}>
                <MiniStat label={t('assessed')} value={p.assessed} />
                <MiniStat label={t('collected')} value={p.collected} />
                <MiniStat label={t('outstanding')} value={p.outstanding} danger={p.outstanding > 0} />
                <MiniStat label={t('waived')} value={p.waived} />
              </View>
            </Card>
          ))}

          {/* Per member */}
          <SectionLabel>{t('byMember', { count: members.length })}</SectionLabel>
          {members.slice(0, 50).map((m, i) => (
            <Card key={`${m.participant_type}-${m.participant_id}-${i}`} style={styles.memberCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={1}>{m.name}</Text>
                <Text style={styles.itemMeta}>
                  {m.role ? `${m.role} · ` : ''}{m.obligations} {t('chargesLower')}
                  {m.open_disputes > 0 ? ` · ${m.open_disputes} ${t('disputesLower')}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={[styles.itemAmount, m.outstanding > 0 && { color: colors.red }]}>{money(m.outstanding)}</Text>
                <Text style={styles.itemMeta}>{t('of')} {money(m.assessed)}</Text>
              </View>
            </Card>
          ))}
          {members.length > 50 && <Text style={styles.hint}>+{members.length - 50} {t('moreMembers')}</Text>}

          {/* Payments received in window */}
          <SectionLabel>{t('paymentsReceived', { count: payments.length })}</SectionLabel>
          {payments.length === 0 && <EmptyNote text={t('noPaymentsInWindow')} />}
          {payments.slice(0, 50).map((p, i) => (
            <Card key={i} style={styles.payRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={1}>{p.member}</Text>
                <Text style={styles.itemMeta} numberOfLines={1}>
                  {p.contribution}{p.period ? ` · ${p.period}` : ''} · {fmtDate(p.paid_at)}
                  {p.method ? ` · ${p.method}` : ''}{p.reference ? ` · ${p.reference}` : ''}
                </Text>
              </View>
              <Text style={styles.itemAmount}>{money(p.amount)}</Text>
            </Card>
          ))}
          {payments.length > 50 && <Text style={styles.hint}>+{payments.length - 50} {t('morePayments')}</Text>}
        </>
      )}
    </DeskScreen>
  );
}

function MiniStat({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 70 }}>
      <Text style={[styles.miniNum, danger && { color: colors.red }]} numberOfLines={1}>{money(value)}</Text>
      <Text style={styles.miniLabel}>{label}</Text>
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 100, paddingVertical: 7, paddingHorizontal: 12,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white, maxWidth: 160,
  },
  chipActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  chipText: { fontSize: 11, fontWeight: '800', color: c.muted },
  chipTextActive: { color: '#fff' },
  fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '800', paddingLeft: 4 },
  twoCol: { flexDirection: 'row', gap: 10 },
  totalsGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  totalCell: { flexBasis: '33%', paddingVertical: 8, paddingHorizontal: 2 },
  totalNum: { fontSize: 14, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  totalLabel: { fontSize: 9, fontWeight: '700', color: c.muted, marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemName: { fontSize: 13, fontWeight: '800', color: c.ink, flex: 1 },
  itemMeta: { fontSize: 10, fontWeight: '600', color: c.muted, marginTop: 2 },
  itemAmount: { fontSize: 13, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  miniGrid: { flexDirection: 'row', gap: 8, marginTop: 6 },
  miniNum: { fontSize: 12, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  miniLabel: { fontSize: 9, fontWeight: '700', color: c.muted, marginTop: 1 },
  memberCard: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hint: { color: c.muted, fontSize: 11, paddingHorizontal: 4 },
}));
