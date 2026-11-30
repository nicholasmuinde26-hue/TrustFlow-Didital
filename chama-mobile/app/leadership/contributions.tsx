import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, EmptyNote, KvRow, Pill, SectionLabel, money, fmtDate } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

const STATE_TONE: Record<string, 'green' | 'amber' | 'red' | 'sky' | 'neutral'> = {
  current: 'green',
  open: 'green',
  overdue: 'red',
  upcoming: 'sky',
  past: 'neutral',
  closed: 'neutral',
};

export default function LeadershipContributionsScreen() {
  const { t } = useI18n();
  const { activeWorkspace, role } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();
  const [yearId, setYearId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['leadership-cal-overview', workspaceId, yearId],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.getCalendarOverview(workspaceId!, yearId),
  });

  const overview = overviewQuery.data;
  const years = overview?.years || [];
  const plans: any[] = overview?.plans || [];
  const archived: any[] = overview?.archived_plans || [];
  const summary = overview?.summary || {};
  const activeYearId = yearId || overview?.financial_year?.id || years[0]?.id || null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['leadership-cal-overview', workspaceId] });

  const planAction = (plan: any, action: 'pause' | 'resume' | 'archive' | 'restore') => {
    const labels: Record<string, [string, string]> = {
      pause: [t('pausePlan'), t('pausePlanQ', { name: plan.name })],
      resume: [t('resumePlan'), t('resumePlanQ', { name: plan.name })],
      archive: [t('archivePlan'), t('archivePlanQ', { name: plan.name })],
      restore: [t('restorePlan'), t('restorePlanQ', { name: plan.name })],
    };
    const [title, msg] = labels[action];
    appAlert(title, msg, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: title,
        style: action === 'archive' ? 'destructive' : 'default',
        onPress: async () => {
          try {
            if (action === 'pause') await leadershipApi.pausePlan(workspaceId!, plan.id);
            else if (action === 'resume') await leadershipApi.resumePlan(workspaceId!, plan.id);
            else if (action === 'archive') await leadershipApi.archivePlan(workspaceId!, plan.id);
            else await leadershipApi.restorePlan(workspaceId!, plan.id);
            refresh();
          } catch (e: any) {
            appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
          }
        },
      },
    ]);
  };

  const runNow = () => {
    appAlert(t('runCalendar'), t('runCalendarQ'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('runNow'),
        onPress: async () => {
          try {
            await leadershipApi.runCalendarNow(workspaceId!);
            refresh();
          } catch (e: any) {
            appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
          }
        },
      },
    ]);
  };

  const renderPlan = (plan: any) => {
    const expanded = expandedId === plan.id;
    const current = plan.periods?.find((p: any) => p.key === plan.current_period_key) || null;
    return (
      <Card key={plan.id} style={styles.planCard}>
        <Pressable onPress={() => setExpandedId(expanded ? null : plan.id)}>
          <View style={styles.planHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.planTitleRow}>
                <Text style={styles.planName} numberOfLines={1}>{plan.name}</Text>
                <Pill label={plan.category || plan.contribution_type || 'plan'} tone="violet" />
                {plan.status === 'paused' && <Pill label={t('paused')} tone="amber" />}
                {plan.pending_change && <Pill label={t('awaitingApproval')} tone="sky" />}
              </View>
              <Text style={styles.planSub} numberOfLines={1}>
                {plan.frequency}
                {plan.amount ? ` · ${money(plan.amount)}` : ' · variable'}
                {plan.applies_to?.mode === 'selected' ? ` · ${plan.applies_to.count} members` : ''}
              </Text>
            </View>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
          </View>
        </Pressable>

        {current && (
          <View style={styles.currentRow}>
            <Text style={styles.currentLabel}>{current.label}</Text>
            <Text style={styles.currentStats}>
              {current.paid_count}/{current.members} paid
              {current.overdue_count > 0 ? ` · ${current.overdue_count} ${t('overdueLower')}` : ''}
            </Text>
          </View>
        )}
        {!plan.aligned && plan.legacy && (
          <Text style={styles.legacyNote}>
            {plan.legacy.open_count} open · {plan.legacy.overdue_count} overdue · {money(plan.legacy.outstanding)} outstanding
          </Text>
        )}

        {expanded && (
          <View style={styles.expanded}>
            {plan.periods?.length > 0 && (
              <View style={styles.periodsWrap}>
                {plan.periods.map((p: any) => (
                  <View key={p.key} style={styles.periodRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.periodLabel}>{p.label}</Text>
                      <Text style={styles.periodSub}>due {fmtDate(p.due_date)}</Text>
                    </View>
                    <Text style={styles.periodMoney}>{money(p.paid)} / {money(p.expected)}</Text>
                    <Pill label={p.state} tone={STATE_TONE[p.state] || 'neutral'} />
                  </View>
                ))}
              </View>
            )}

            <View style={styles.actionsRow}>
              <Pressable style={styles.actionChip} onPress={() => router.push({ pathname: '/leadership/plan-grid', params: { planId: plan.id } } as any)}>
                <Ionicons name="grid-outline" size={13} color={colors.ink} />
                <Text style={styles.actionChipText}>{t('whoPaid')}</Text>
              </Pressable>
              <Pressable style={styles.actionChip} onPress={() => router.push({ pathname: '/leadership/plan-editor', params: { planId: plan.id } } as any)}>
                <Ionicons name="create-outline" size={13} color={colors.ink} />
                <Text style={styles.actionChipText}>{t('edit')}</Text>
              </Pressable>
              {plan.status === 'active' && plan.can_pause_or_archive !== false && (
                <Pressable style={styles.actionChip} onPress={() => planAction(plan, 'pause')}>
                  <Ionicons name="pause-outline" size={13} color={colors.orange} />
                  <Text style={[styles.actionChipText, { color: colors.orange }]}>{t('pause')}</Text>
                </Pressable>
              )}
              {plan.status === 'paused' && (
                <Pressable style={styles.actionChip} onPress={() => planAction(plan, 'resume')}>
                  <Ionicons name="play-outline" size={13} color={colors.green} />
                  <Text style={[styles.actionChipText, { color: colors.green }]}>{t('resume')}</Text>
                </Pressable>
              )}
              {plan.can_pause_or_archive !== false && plan.status !== 'archived' && (
                <Pressable style={styles.actionChip} onPress={() => planAction(plan, 'archive')}>
                  <Ionicons name="archive-outline" size={13} color={colors.red} />
                  <Text style={[styles.actionChipText, { color: colors.red }]}>{t('archive')}</Text>
                </Pressable>
              )}
              {plan.status === 'archived' && (
                <Pressable style={styles.actionChip} onPress={() => planAction(plan, 'restore')}>
                  <Ionicons name="refresh-outline" size={13} color={colors.green} />
                  <Text style={[styles.actionChipText, { color: colors.green }]}>{t('restore')}</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      </Card>
    );
  };

  return (
    <DeskScreen
      title={t('contribPlans')}
      subtitle={activeWorkspace?.name}
      refreshing={overviewQuery.isRefetching}
      onRefresh={refresh}
    >
      {/* Year selector */}
      {years.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.yearRow}>
          {years.map((y: any) => {
            const active = String(y.id) === String(activeYearId);
            return (
              <Pressable key={y.id} style={[styles.yearChip, active && styles.yearChipActive]} onPress={() => setYearId(y.id)}>
                <Text style={[styles.yearChipText, active && styles.yearChipTextActive]}>{y.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Summary strip */}
      <Card>
        <View style={styles.summaryGrid}>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryNum}>{summary.aligned_plans ?? 0}</Text>
            <Text style={styles.summaryLabel}>{t('alignedPlans')}</Text>
          </View>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryNum}>{money(summary.outstanding_now)}</Text>
            <Text style={styles.summaryLabel}>{t('outstandingNow')}</Text>
          </View>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryNum}>{summary.overdue_members ?? 0}</Text>
            <Text style={styles.summaryLabel}>{t('overdueMembers')}</Text>
          </View>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryNum}>{money(summary.collected_this_period)}</Text>
            <Text style={styles.summaryLabel}>{t('collectedPeriod')}</Text>
          </View>
        </View>
      </Card>

      <View style={styles.toolbarRow}>
        <Pressable style={styles.primaryBtn} onPress={() => router.push('/leadership/plan-editor' as any)}>
          <Ionicons name="add" size={16} color="#fff" />
          <Text style={styles.primaryBtnText}>{t('newPlan')}</Text>
        </Pressable>
        <Pressable style={styles.ghostBtn} onPress={runNow}>
          <Ionicons name="flash-outline" size={14} color={colors.ink} />
          <Text style={styles.ghostBtnText}>{t('runNow')}</Text>
        </Pressable>
      </View>

      {overview?.needs_financial_year && (
        <Card style={styles.noteCard}>
          <Text style={styles.planSub}>
            {t('noFinancialYearHint')}
          </Text>
        </Card>
      )}

      <SectionLabel>{t('activePlans', { count: plans.length })}</SectionLabel>
      {plans.length === 0 && !overviewQuery.isLoading && <EmptyNote text={t('noPlansYet')} />}
      {plans.map(renderPlan)}

      {archived.length > 0 && (
        <>
          <SectionLabel>{t('archivedPlans')}</SectionLabel>
          {archived.map(renderPlan)}
        </>
      )}

      {role !== 'auditor' && (
        <Card style={styles.noteCard}>
          <KvRow label={t('financialYear')} value={overview?.financial_year?.label || '—'} />
          {overview?.financial_year?.start_date && (
            <KvRow label={t('yearRange')} value={`${fmtDate(overview.financial_year.start_date)} – ${fmtDate(overview.financial_year.end_date)}`} />
          )}
        </Card>
      )}
    </DeskScreen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  yearRow: { gap: 8, paddingVertical: 2 },
  yearChip: {
    paddingVertical: 7, paddingHorizontal: 14, borderRadius: 100,
    backgroundColor: c.white, borderWidth: 1, borderColor: c.line,
  },
  yearChipActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  yearChipText: { fontSize: 12, fontWeight: '800', color: c.muted },
  yearChipTextActive: { color: '#fff' },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  summaryCell: { flexBasis: '50%', paddingVertical: 8, paddingHorizontal: 4 },
  summaryNum: { fontSize: 15, fontWeight: '900', color: c.ink },
  summaryLabel: { fontSize: 10, fontWeight: '700', color: c.muted, marginTop: 2 },
  toolbarRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#7c3aed', borderRadius: 12, paddingVertical: 12,
  },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  ghostBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  ghostBtnText: { color: c.ink, fontSize: 13, fontWeight: '800' },
  planCard: { gap: 8 },
  planHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  planName: { fontSize: 15, fontWeight: '900', color: c.ink, flexShrink: 1 },
  planSub: { fontSize: 11, color: c.muted, marginTop: 3, fontWeight: '600' },
  currentRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: `${colors.green}0d`, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7,
  },
  currentLabel: { fontSize: 12, fontWeight: '800', color: c.ink },
  currentStats: { fontSize: 11, fontWeight: '700', color: c.muted },
  legacyNote: { fontSize: 11, fontWeight: '600', color: c.muted },
  expanded: { gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10 },
  periodsWrap: { gap: 2 },
  periodRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: `${c.line}66`,
  },
  periodLabel: { fontSize: 12, fontWeight: '800', color: c.ink },
  periodSub: { fontSize: 10, color: c.muted, fontWeight: '600' },
  periodMoney: { fontSize: 11, fontWeight: '800', color: c.ink, fontVariant: ['tabular-nums'] },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 100, paddingVertical: 6, paddingHorizontal: 12,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  actionChipText: { fontSize: 11, fontWeight: '800', color: c.ink },
  noteCard: { gap: 0 },
}));
