import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, EmptyNote, Field, Pill, SectionLabel, money, fmtDate } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

const REASON_TYPES = ['late_payment', 'meeting_absence', 'custom'] as const;

function asList(res: any, key: string): any[] {
  const raw = res?.[key] || res?.data?.[key] || (Array.isArray(res) ? res : []);
  return Array.isArray(raw) ? raw : [];
}

// Fines & penalties: issue, remind, share-out collected fines, approve
// burial penalty waivers — the treasurer's penalty console.
export default function LeadershipFinesScreen() {
  const { t } = useI18n();
  const { activeWorkspace, role } = useWorkspace();
  const canFine = ['treasurer', 'chairperson'].includes(role);
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();

  const [showIssue, setShowIssue] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [reasonType, setReasonType] = useState<string>('custom');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [openShareout, setOpenShareout] = useState<string | null>(null);

  const finesQuery = useQuery({
    queryKey: ['leadership-fines', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.listFines(workspaceId!),
  });
  const membersQuery = useQuery({
    queryKey: ['leadership-members', workspaceId],
    enabled: Boolean(workspaceId) && showIssue,
    queryFn: () => leadershipApi.getMembers(workspaceId!),
  });
  const shareoutsQuery = useQuery({
    queryKey: ['leadership-fine-shareouts', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.listFineShareouts(workspaceId!),
  });
  const waiversQuery = useQuery({
    queryKey: ['leadership-penalty-waivers', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      try { return await leadershipApi.listPenaltyWaivers(workspaceId!); } catch { return []; }
    },
  });

  const finesData = finesQuery.data || {};
  const fines: any[] = asList(finesData, 'fines');
  const totals = finesData?.totals || {};
  const members: any[] = useMemo(() => {
    const raw = membersQuery.data;
    const list = Array.isArray(raw) ? raw : raw?.members || [];
    return list.filter((m: any) => m.status === 'active' || !m.status);
  }, [membersQuery.data]);
  const shareouts: any[] = asList(shareoutsQuery.data, 'shareouts').length
    ? asList(shareoutsQuery.data, 'shareouts')
    : asList(shareoutsQuery.data, 'batches');
  const waivers: any[] = Array.isArray(waiversQuery.data) ? waiversQuery.data : asList(waiversQuery.data, 'waivers');

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['leadership-fines', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-fine-shareouts', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-penalty-waivers', workspaceId] });
  };

  const issueFine = async () => {
    if (!memberId) { appAlert(t('error'), t('errPickMember')); return; }
    if (!amount || Number(amount) <= 0) { appAlert(t('error'), t('errAmount')); return; }
    if (reason.trim().length < 3) { appAlert(t('error'), t('errReasonShort')); return; }
    setBusy(true);
    try {
      await leadershipApi.createFine(workspaceId!, {
        memberId,
        reasonType,
        reason: reason.trim(),
        amount: Number(amount),
        dueDate: dueDate || undefined,
      });
      appAlert(t('success'), t('fineIssued'));
      setShowIssue(false);
      setMemberId(''); setAmount(''); setReason(''); setDueDate('');
      refresh();
    } catch (e: any) {
      appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const remind = (fine: any) => {
    appAlert(t('sendReminder'), t('sendReminderQ', { name: fine.memberName }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('send'),
        onPress: async () => {
          try { await leadershipApi.remindFine(workspaceId!, fine.id); refresh(); }
          catch (e: any) { appAlert(t('error'), e?.response?.data?.message || t('actionFailed')); }
        },
      },
    ]);
  };

  const shareoutAction = (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    fn()
      .then(() => { appAlert(t('success'), msg); refresh(); })
      .catch((e: any) => appAlert(t('error'), e?.response?.data?.message || t('actionFailed')))
      .finally(() => setBusy(false));
  };

  const shareoutItemName = (item: any) =>
    item.member_id?.user_id?.name || item.member_id?.name || item.member_name || t('memberFallback');

  const payShareoutItem = (b: any, item: any, method: string) => {
    shareoutAction(
      () => leadershipApi.payFineShareoutItem(workspaceId!, b._id || b.id, item._id || item.id, method),
      t('shareoutPaid')
    );
  };

  const confirmPayItem = (b: any, item: any) => {
    appAlert(t('markPaid'), `${shareoutItemName(item)} · ${money(item.amount)}`, [
      { text: t('cancel'), style: 'cancel' },
      { text: 'M-Pesa', onPress: () => payShareoutItem(b, item, 'mpesa') },
      { text: t('cash'), onPress: () => payShareoutItem(b, item, 'cash') },
      { text: t('wallet'), onPress: () => payShareoutItem(b, item, 'wallet') },
    ]);
  };

  const approveWaiver = (w: any) => {
    appAlert(t('approveWaiver'), t('approveWaiverQ'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('approve'),
        onPress: () => shareoutAction(
          () => leadershipApi.approvePenaltyWaiver(w._id || w.id, { status: 'approved' }),
          t('waiverApproved')
        ),
      },
    ]);
  };

  return (
    <DeskScreen
      title={t('finesSection')}
      subtitle={workspaceId}
      refreshing={finesQuery.isRefetching}
      onRefresh={refresh}
    >
      {/* Totals */}
      <Card>
        <View style={styles.totalsGrid}>
          {[
            [t('assessed'), totals.assessed],
            [t('collected'), totals.collected],
            [t('outstanding'), totals.outstanding],
            [t('availableShareout'), totals.availableForShareout],
          ].map(([label, val]) => (
            <View key={label as string} style={styles.totalCell}>
              <Text style={styles.totalNum} numberOfLines={1}>{money(val as number)}</Text>
              <Text style={styles.totalLabel}>{label as string}</Text>
            </View>
          ))}
        </View>
      </Card>

      {/* Issue fine */}
      {canFine && (
        <Pressable style={styles.issueBtn} onPress={() => setShowIssue(!showIssue)}>
          <Ionicons name={showIssue ? 'chevron-up' : 'add'} size={16} color="#fff" />
          <Text style={styles.issueBtnText}>{t('issueFine')}</Text>
        </Pressable>
      )}
      {showIssue && (
        <Card style={{ gap: 10 }}>
          <Text style={styles.fieldLabel}>{t('member')}</Text>
          <View style={styles.chipWrap}>
            {members.map((m: any) => {
              const id = String(m._id || m.id);
              const active = memberId === id;
              return (
                <Pressable key={id} style={[styles.chip, active && styles.chipActive]} onPress={() => setMemberId(id)}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                    {m.name || m.user_id?.name || 'Member'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.fieldLabel}>{t('fineType')}</Text>
          <View style={styles.chipWrap}>
            {REASON_TYPES.map((rt) => (
              <Pressable key={rt} style={[styles.chip, reasonType === rt && styles.chipActive]} onPress={() => setReasonType(rt)}>
                <Text style={[styles.chipText, reasonType === rt && styles.chipTextActive]}>{t(`fineType_${rt}` as any)}</Text>
              </Pressable>
            ))}
          </View>
          <Field label={t('amount')} value={amount} onChangeText={setAmount} keyboardType="numeric" />
          <Field label={t('reason')} value={reason} onChangeText={setReason} placeholder={t('reasonPh')} multiline />
          <Field label={t('dueDateOpt')} value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" />
          <Pressable style={[styles.issueBtn, { alignSelf: 'stretch' }, busy && { opacity: 0.6 }]} onPress={issueFine} disabled={busy}>
            <Text style={styles.issueBtnText}>{busy ? t('saving') : t('issueFine')}</Text>
          </Pressable>
        </Card>
      )}

      {/* Fine list */}
      <SectionLabel>{t('finesList', { count: fines.length })}</SectionLabel>
      {finesQuery.isLoading && <EmptyNote text={t('loading')} />}
      {!finesQuery.isLoading && fines.length === 0 && <EmptyNote text={t('noFines')} />}
      {fines.map((f) => (
        <Card key={f.id} style={{ gap: 6 }}>
          <View style={styles.rowBetween}>
            <Text style={styles.itemName} numberOfLines={1}>{f.memberName}</Text>
            <Pill label={f.status} tone={f.status === 'outstanding' ? 'amber' : f.status === 'paid' ? 'green' : 'neutral'} />
          </View>
          <Text style={styles.itemMeta} numberOfLines={2}>{f.reason}</Text>
          <View style={styles.moneyRow}>
            <Text style={styles.moneyVal}>{money(f.amount)}</Text>
            {f.outstanding > 0 && f.outstanding !== f.amount && (
              <Text style={styles.moneySub}>{t('outstanding')}: {money(f.outstanding)}</Text>
            )}
            <Text style={styles.moneySub}>due {fmtDate(f.dueDate)}</Text>
            {f.reminderCount > 0 && <Text style={styles.moneySub}>· {f.reminderCount} {t('remindersLower')}</Text>}
          </View>
          {f.status === 'outstanding' && f.outstanding > 0 && canFine && (
            <Pressable style={styles.remindBtn} onPress={() => remind(f)}>
              <Ionicons name="notifications-outline" size={13} color={colors.ink} />
              <Text style={styles.remindBtnText}>{t('sendReminder')}</Text>
            </Pressable>
          )}
        </Card>
      ))}

      {/* Share-outs */}
      {shareouts.length > 0 && (
        <>
          <SectionLabel>{t('fineShareouts')}</SectionLabel>
          {shareouts.map((b: any) => {
            const bid = String(b._id || b.id);
            const expanded = openShareout === bid;
            const items: any[] = b.items || [];
            const paidCount = items.filter((i: any) => i.status === 'paid').length;
            return (
              <Card key={bid} style={{ gap: 6 }}>
                <Pressable onPress={() => setOpenShareout(expanded ? null : bid)}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.itemName}>{money(b.total_amount ?? b.totalAmount)}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Pill label={b.status} tone={b.status === 'approved' ? 'green' : b.status === 'pending_approval' ? 'amber' : 'neutral'} />
                      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
                    </View>
                  </View>
                  <Text style={styles.itemMeta}>
                    {items.length} {t('membersLower')} · {paidCount} {t('paid').toLowerCase()} · {fmtDate(b.createdAt || b.created_at)}
                  </Text>
                </Pressable>
                {expanded && items.map((item: any) => {
                  const iid = String(item._id || item.id);
                  const isPaid = item.status === 'paid';
                  return (
                    <View key={iid} style={styles.shareoutItem}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemName} numberOfLines={1}>{shareoutItemName(item)}</Text>
                        <Text style={styles.itemMeta}>{isPaid ? `${t('paid')} · ${item.disbursement_method || ''}` : money(item.amount)}</Text>
                      </View>
                      {!isPaid && role === 'treasurer' && b.status === 'approved' && (
                        <Pressable style={styles.remindBtn} onPress={() => confirmPayItem(b, item)}>
                          <Text style={styles.remindBtnText}>{t('markPaid')}</Text>
                        </Pressable>
                      )}
                      {isPaid && <Pill label={t('paid')} tone="green" />}
                    </View>
                  );
                })}
                {role === 'chairperson' && b.status === 'pending_approval' && (
                  <Pressable style={styles.remindBtn} onPress={() => shareoutAction(() => leadershipApi.approveFineShareout(workspaceId!, bid), t('shareoutApproved'))}>
                    <Text style={styles.remindBtnText}>{t('approveDistribution')}</Text>
                  </Pressable>
                )}
                {role !== 'auditor' && ['treasurer', 'chairperson'].includes(role) && (b.status === 'approved' || b.status === 'pending_approval') && (
                  <Pressable style={styles.remindBtn} onPress={() => shareoutAction(() => leadershipApi.cancelFineShareout(workspaceId!, bid), t('shareoutCancelled'))}>
                    <Text style={[styles.remindBtnText, { color: colors.red }]}>{t('cancelShareout')}</Text>
                  </Pressable>
                )}
              </Card>
            );
          })}
        </>
      )}

      {/* Penalty waivers */}
      {waivers.length > 0 && (
        <>
          <SectionLabel>{t('penaltyWaivers')}</SectionLabel>
          {waivers.map((w: any) => {
            const wStatus = w.approval?.status || w.status || 'pending';
            const canDecide = ['treasurer', 'chairperson'].includes(role);
            return (
              <Card key={w._id || w.id} style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.itemName} numberOfLines={1}>{w.member_name || w.memberName || w.membership?.user_id?.name || t('memberFallback')}</Text>
                  <Pill label={wStatus} tone={wStatus === 'pending' ? 'amber' : wStatus === 'approved' ? 'green' : 'neutral'} />
                </View>
                {!!(w.reason || w.waiver?.reason) && <Text style={styles.itemMeta} numberOfLines={2}>{w.reason || w.waiver?.reason}</Text>}
                {canDecide && wStatus === 'pending' && (
                  <Pressable style={styles.remindBtn} onPress={() => approveWaiver(w)}>
                    <Text style={styles.remindBtnText}>{t('approveWaiver')}</Text>
                  </Pressable>
                )}
              </Card>
            );
          })}
        </>
      )}
    </DeskScreen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  totalsGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  totalCell: { flexBasis: '50%', paddingVertical: 8, paddingHorizontal: 4 },
  totalNum: { fontSize: 16, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  totalLabel: { fontSize: 10, fontWeight: '700', color: c.muted, marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.4 },
  issueBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#7c3aed', borderRadius: 12, paddingVertical: 12,
  },
  issueBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '800', paddingLeft: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 100, paddingVertical: 7, paddingHorizontal: 12,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white, maxWidth: 150,
  },
  chipActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  chipText: { fontSize: 11, fontWeight: '800', color: c.muted },
  chipTextActive: { color: '#fff' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemName: { fontSize: 13, fontWeight: '800', color: c.ink, flex: 1 },
  itemMeta: { fontSize: 11, fontWeight: '600', color: c.muted, lineHeight: 15 },
  moneyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  moneyVal: { fontSize: 13, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  moneySub: { fontSize: 10, fontWeight: '700', color: c.muted },
  remindBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 10, paddingVertical: 9, marginTop: 4,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  remindBtnText: { fontSize: 12, fontWeight: '800', color: c.ink },
  shareoutItem: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderTopWidth: 1, borderTopColor: `${c.line}55`, paddingTop: 8,
  },
}));
