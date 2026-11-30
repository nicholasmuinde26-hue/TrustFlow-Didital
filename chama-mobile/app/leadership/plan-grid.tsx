import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, EmptyNote, money } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

// Member × period "who paid which month" grid for one contribution plan.
export default function LeadershipPlanGridScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const { planId } = useLocalSearchParams<{ planId: string }>();

  const gridQuery = useQuery({
    queryKey: ['leadership-plan-grid', workspaceId, planId],
    enabled: Boolean(workspaceId && planId),
    queryFn: () => leadershipApi.getPlanGrid(workspaceId!, planId!),
  });

  const grid = gridQuery.data;
  const periods: any[] = grid?.periods || [];
  const rows: any[] = grid?.rows || [];
  const cellWidth = 64;

  const cellTone = (cell: any) => {
    if (!cell) return { bg: 'transparent', label: '·', fg: colors.muted };
    if (cell.status === 'paid' || cell.status === 'prepaid') return { bg: `${colors.green}22`, label: '✓', fg: colors.green };
    if (cell.status === 'partially_paid') return { bg: `${colors.orange}22`, label: '◐', fg: colors.orange };
    if (cell.status === 'overdue') return { bg: `${colors.red}20`, label: '!', fg: colors.red };
    if (cell.status === 'waived') return { bg: `${colors.muted}18`, label: '–', fg: colors.muted };
    return { bg: `${colors.muted}10`, label: '○', fg: colors.muted };
  };

  return (
    <DeskScreen
      title={grid?.plan?.name || t('whoPaidGrid')}
      subtitle={grid?.financial_year?.label}
      refreshing={gridQuery.isRefetching}
      onRefresh={() => gridQuery.refetch()}
    >
      {gridQuery.isLoading && <EmptyNote text={t('loading')} />}
      {gridQuery.isError && <EmptyNote text={t('loadFailed')} />}
      {grid && periods.length === 0 && <EmptyNote text={t('notCalendarAligned')} />}

      {grid && periods.length > 0 && (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              {/* Header row */}
              <View style={[styles.row, styles.headerRow]}>
                <View style={[styles.nameCell, { width: 140 }]}>
                  <Text style={styles.headerText}>{t('member')}</Text>
                </View>
                {periods.map((p) => (
                  <View key={p.key} style={[styles.cell, { width: cellWidth }]}>
                    <Text style={styles.headerText} numberOfLines={2}>{p.label}</Text>
                  </View>
                ))}
                <View style={[styles.cell, { width: 76 }]}>
                  <Text style={styles.headerText}>{t('outstanding')}</Text>
                </View>
              </View>

              {/* Member rows */}
              {rows.map((row) => (
                <View key={row.membership_id} style={styles.row}>
                  <View style={[styles.nameCell, { width: 140 }]}>
                    <Text style={styles.memberName} numberOfLines={1}>{row.name}</Text>
                    <Text style={styles.memberMeta}>{row.role}</Text>
                  </View>
                  {periods.map((p) => {
                    const cell = row.cells?.[p.key];
                    const tone = cellTone(cell);
                    return (
                      <View key={p.key} style={[styles.cell, { width: cellWidth }]}>
                        <View style={[styles.cellBox, { backgroundColor: tone.bg }]}>
                          <Text style={[styles.cellGlyph, { color: tone.fg }]}>{tone.label}</Text>
                        </View>
                        {cell && cell.expected > 0 && (
                          <Text style={styles.cellAmt} numberOfLines={1}>
                            {money(cell.paid)}/{money(cell.expected)}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                  <View style={[styles.cell, { width: 76 }]}>
                    <Text style={[styles.outAmt, row.outstanding_total > 0 && { color: colors.red }]} numberOfLines={1}>
                      {money(row.outstanding_total)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </ScrollView>
        </Card>
      )}

      {grid && (
        <Card>
          <Text style={styles.legendTitle}>{t('gridLegend')}</Text>
          <View style={styles.legendRow}>
            {[
              [colors.green, t('legendPaid')],
              [colors.orange, t('legendPartial')],
              [colors.red, t('legendOverdue')],
              [colors.muted, t('legendNone')],
            ].map(([color, label]) => (
              <View key={label as string} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: color as string }]} />
                <Text style={styles.legendText}>{label as string}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.dueNote}>{t('gridDueNote')}</Text>
        </Card>
      )}
    </DeskScreen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: `${c.line}55` },
  headerRow: { backgroundColor: `${c.muted}10` },
  headerText: { fontSize: 9, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.3 },
  nameCell: { paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center' },
  memberName: { fontSize: 12, fontWeight: '800', color: c.ink },
  memberMeta: { fontSize: 9, fontWeight: '700', color: c.muted, textTransform: 'capitalize' },
  cell: { paddingHorizontal: 3, paddingVertical: 6, alignItems: 'center', minHeight: 52 },
  cellBox: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cellGlyph: { fontSize: 13, fontWeight: '900' },
  cellAmt: { fontSize: 8, fontWeight: '700', color: c.muted, marginTop: 3, fontVariant: ['tabular-nums'] },
  outAmt: { fontSize: 11, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  legendTitle: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 3 },
  legendText: { fontSize: 11, fontWeight: '700', color: c.muted },
  dueNote: { fontSize: 10, color: c.muted, marginTop: 10, lineHeight: 14 },
}));
