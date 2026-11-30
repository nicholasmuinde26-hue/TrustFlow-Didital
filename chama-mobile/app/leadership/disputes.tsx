import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, EmptyNote, Field, Pill, money, fmtDate } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

type Outcome = 'upheld' | 'adjusted' | 'waived';

// Treasurer/chairperson queue for member disputes on charges.
export default function LeadershipDisputesScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'open' | 'all'>('open');
  const [resolving, setResolving] = useState<any>(null);
  const [outcome, setOutcome] = useState<Outcome>('upheld');
  const [adjusted, setAdjusted] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const disputesQuery = useQuery({
    queryKey: ['leadership-ob-disputes', workspaceId, status],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.listObligationDisputes(workspaceId!, status === 'open' ? { status: 'open' } : {}),
  });

  const disputes: any[] = disputesQuery.data?.disputes || [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['leadership-ob-disputes', workspaceId] });

  const openResolve = (d: any) => {
    setResolving(d);
    setOutcome('upheld');
    setAdjusted(d.obligation?.expectedAmount || '');
    setNote('');
  };

  const submitResolve = async () => {
    if (!resolving) return;
    if (note.trim().length < 3) { appAlert(t('error'), t('resolutionNoteRequired')); return; }
    if (outcome === 'adjusted' && (!adjusted || Number(adjusted) <= 0)) { appAlert(t('error'), t('errAmount')); return; }
    setBusy(true);
    try {
      await leadershipApi.resolveObligationDispute(workspaceId!, resolving.id, {
        outcome,
        adjustedAmount: outcome === 'adjusted' ? Number(adjusted) : undefined,
        resolutionNote: note.trim(),
      });
      appAlert(t('success'), t('disputeResolved'));
      setResolving(null);
      refresh();
    } catch (e: any) {
      appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const statusTone = (s: string) =>
    s === 'open' ? 'amber' : s === 'upheld' ? 'red' : 'green';

  return (
    <DeskScreen
      title={t('chargeDisputes')}
      subtitle={workspaceId}
      refreshing={disputesQuery.isRefetching}
      onRefresh={refresh}
    >
      <View style={styles.chipWrap}>
        {(['open', 'all'] as const).map((s) => (
          <Pressable key={s} style={[styles.chip, status === s && styles.chipActive]} onPress={() => setStatus(s)}>
            <Text style={[styles.chipText, status === s && styles.chipTextActive]}>{s === 'open' ? t('open') : t('all')}</Text>
          </Pressable>
        ))}
      </View>

      {disputesQuery.isLoading && <EmptyNote text={t('loading')} />}
      {!disputesQuery.isLoading && disputes.length === 0 && <EmptyNote text={t('noDisputes')} />}

      {disputes.map((d) => {
        const ob = d.obligation || {};
        const outstanding = Math.max(0, Number(ob.expectedAmount || 0) - Number(ob.paidAmount || 0));
        return (
          <Card key={d.id} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={1}>{d.memberName || t('memberFallback')}</Text>
                <Text style={styles.itemMeta} numberOfLines={1}>
                  {ob.planName || t('contributionFallback')} · due {fmtDate(ob.dueDate)} · raised {fmtDate(d.createdAt)}
                </Text>
              </View>
              <Pill label={d.status} tone={statusTone(d.status) as any} />
            </View>
            <View style={styles.reasonBox}>
              <Text style={styles.reasonText}>“{d.reason}”</Text>
              {!!d.details && <Text style={styles.detailsText}>{d.details}</Text>}
            </View>
            <View style={styles.moneyRow}>
              <Text style={styles.moneyLabel}>{t('expected')}</Text>
              <Text style={styles.moneyVal}>{money(ob.expectedAmount)}</Text>
              <Text style={styles.moneyLabel}>{t('paid')}</Text>
              <Text style={styles.moneyVal}>{money(ob.paidAmount)}</Text>
              <Text style={styles.moneyLabel}>{t('outstanding')}</Text>
              <Text style={[styles.moneyVal, outstanding > 0 && { color: colors.red }]}>{money(outstanding)}</Text>
            </View>
            {d.status === 'open' ? (
              <Pressable style={styles.resolveBtn} onPress={() => openResolve(d)}>
                <Ionicons name="hammer-outline" size={14} color="#fff" />
                <Text style={styles.resolveBtnText}>{t('resolveDispute')}</Text>
              </Pressable>
            ) : (
              <Text style={styles.resolvedNote}>
                {t('resolvedAs', { outcome: d.status })}{d.resolutionNote ? ` — ${d.resolutionNote}` : ''}
                {d.adjustedAmount ? ` (${money(d.adjustedAmount)})` : ''}
              </Text>
            )}
          </Card>
        );
      })}

      {/* Resolve form */}
      {resolving && (
        <Card style={{ gap: 10, borderColor: '#7c3aed' }}>
          <Text style={styles.resolveTitle}>{t('resolveTitle', { name: resolving.memberName || t('memberFallback') })}</Text>
          <View style={styles.chipWrap}>
            {([
              ['upheld', t('outcomeUphold'), 'red'],
              ['adjusted', t('outcomeAdjust'), 'sky'],
              ['waived', t('outcomeWaive'), 'green'],
            ] as const).map(([value, label, color]) => (
              <Pressable
                key={value}
                style={[styles.outcomeChip, outcome === value && { backgroundColor: color === 'red' ? colors.red : color === 'sky' ? '#0369a1' : colors.green, borderColor: 'transparent' }]}
                onPress={() => setOutcome(value)}
              >
                <Text style={[styles.chipText, outcome === value && { color: '#fff' }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>
            {outcome === 'upheld' && t('outcomeUpholdHint')}
            {outcome === 'adjusted' && t('outcomeAdjustHint')}
            {outcome === 'waived' && t('outcomeWaiveHint')}
          </Text>
          {outcome === 'adjusted' && (
            <Field label={t('adjustedTotal')} value={adjusted} onChangeText={setAdjusted} keyboardType="numeric" />
          )}
          <Field label={t('resolutionNote')} value={note} onChangeText={setNote} placeholder={t('resolutionNotePh')} multiline />
          <View style={styles.resolveActions}>
            <Pressable style={styles.cancelBtn} onPress={() => setResolving(null)}>
              <Text style={styles.cancelBtnText}>{t('cancel')}</Text>
            </Pressable>
            <Pressable style={[styles.resolveBtn, { flex: 1 }, busy && { opacity: 0.6 }]} onPress={submitResolve} disabled={busy}>
              <Text style={styles.resolveBtnText}>{busy ? t('saving') : t('confirmResolution')}</Text>
            </Pressable>
          </View>
        </Card>
      )}
    </DeskScreen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  chipWrap: { flexDirection: 'row', gap: 8 },
  chip: {
    borderRadius: 100, paddingVertical: 7, paddingHorizontal: 14,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  chipActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  chipText: { fontSize: 12, fontWeight: '800', color: c.muted },
  chipTextActive: { color: '#fff' },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  itemName: { fontSize: 14, fontWeight: '800', color: c.ink, flex: 1 },
  itemMeta: { fontSize: 11, fontWeight: '600', color: c.muted, marginTop: 2 },
  reasonBox: {
    backgroundColor: `${colors.orange}0d`, borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 8, borderLeftWidth: 3, borderLeftColor: colors.orange,
  },
  reasonText: { fontSize: 12, fontWeight: '700', color: c.ink, fontStyle: 'italic' },
  detailsText: { fontSize: 11, color: c.muted, marginTop: 4, lineHeight: 15 },
  moneyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  moneyLabel: { fontSize: 10, fontWeight: '700', color: c.muted, textTransform: 'uppercase' },
  moneyVal: { fontSize: 12, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  resolveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#7c3aed', borderRadius: 10, paddingVertical: 10,
  },
  resolveBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  resolvedNote: { fontSize: 11, fontWeight: '700', color: colors.green, paddingTop: 4 },
  resolveTitle: { fontSize: 14, fontWeight: '900', color: c.ink },
  outcomeChip: {
    borderRadius: 100, paddingVertical: 7, paddingHorizontal: 14,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  hint: { color: c.muted, fontSize: 11, lineHeight: 15, paddingHorizontal: 4 },
  resolveActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: {
    borderRadius: 10, paddingVertical: 10, paddingHorizontal: 18,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  cancelBtnText: { fontSize: 13, fontWeight: '800', color: c.ink },
}));
