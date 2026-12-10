import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { ENTRY_CATEGORIES, prettyCategory } from '../../src/features/personal/categories';
import {
  useAcknowledgePersonalDebt, useCreateIouShare, useCreatePersonalBudget, useCreatePersonalDebt,
  useDeletePersonalBudget, useDeletePersonalDebt, useDeletePersonalPayee, usePersonalBadges,
  usePersonalBudgets, usePersonalDebts, usePersonalDebtsWithMe, usePersonalPayees,
  usePersonalSummary, useSendIouLink,
  usePersonalTrustScore, useRevokeTrustShare, useShareTrustScore, useMyVerification,
  useGuardianLinks, useGuardianMutations,
} from '../../src/features/personal/hooks';
import type { PersonalDebt } from '../../src/features/personal/types';
import { personalApi } from '../../src/features/personal/api';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function PersonalMoreScreen() {
  const styles = useThemedStyles(makeStyles);
  const colors = useAppColors();
  const insets = useSafeAreaInsets();

  const summaryQ = usePersonalSummary();
  const budgetsQ = usePersonalBudgets();
  const debtsQ = usePersonalDebts();
  const debtsWithMeQ = usePersonalDebtsWithMe();
  const payeesQ = usePersonalPayees();
  const badgesQ = usePersonalBadges();

  const createBudget = useCreatePersonalBudget();
  const deleteBudget = useDeletePersonalBudget();
  const deletePayee = useDeletePersonalPayee();
  const createDebt = useCreatePersonalDebt();
  const deleteDebt = useDeletePersonalDebt();
  const acknowledge = useAcknowledgePersonalDebt();
  const createIouShare = useCreateIouShare();
  const sendIouLink = useSendIouLink();

  const [budgetForm, setBudgetForm] = useState({ category: 'food', period: 'monthly', amount: '', isOverall: false });
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [debtForm, setDebtForm] = useState({ direction: 'lent' as 'borrowed' | 'lent', counterparty: '', counterpartyPhone: '', principal: '', reason: '', dueDate: '' });
  const [showDebtForm, setShowDebtForm] = useState(false);

  const currency = summaryQ.data?.currency || 'KES';
  const budgets = budgetsQ.data || [];
  const myDebts = (debtsQ.data || []).filter((d) => d.status === 'active');
  const debtsWithMe = (debtsWithMeQ.data || []).filter((d) => d.status === 'active');

  const submitBudget = async () => {
    const amt = Number(budgetForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) { toastApi.error('Enter a budget amount'); return; }
    try {
      await createBudget.mutateAsync({
        category: budgetForm.isOverall ? undefined : budgetForm.category,
        period: budgetForm.period,
        amount: amt,
        isOverall: budgetForm.isOverall,
      });
      toastApi.success('Budget set');
      setShowBudgetForm(false);
      setBudgetForm({ category: 'food', period: 'monthly', amount: '', isOverall: false });
    } catch {
      toastApi.error('Could not save budget');
    }
  };

  const submitDebt = async () => {
    const amt = Number(debtForm.principal);
    if (!debtForm.counterparty.trim()) { toastApi.error('Who is the other person?'); return; }
    if (!Number.isFinite(amt) || amt <= 0) { toastApi.error('Enter an amount'); return; }
    try {
      await createDebt.mutateAsync({
        direction: debtForm.direction,
        counterparty: debtForm.counterparty.trim(),
        counterpartyPhone: debtForm.counterpartyPhone.trim() || undefined,
        principal: amt,
        reason: debtForm.reason.trim() || undefined,
        dueDate: debtForm.dueDate || undefined,
      });
      toastApi.success('Debt recorded');
      setShowDebtForm(false);
      setDebtForm({ direction: 'lent', counterparty: '', counterpartyPhone: '', principal: '', reason: '', dueDate: '' });
    } catch {
      toastApi.error('Could not save debt');
    }
  };

  const removeBudget = async (id: string) => {
    if (await appConfirm('Delete budget', 'Remove this spending ceiling?')) deleteBudget.mutate(id);
  };
  const removeDebt = async (d: PersonalDebt) => {
    if (await appConfirm('Delete debt', `Remove the record with ${d.counterparty}? Linked money entries are kept.`)) deleteDebt.mutate(d._id);
  };
  const ackDebt = (id: string) =>
    acknowledge.mutate(id, { onSuccess: () => toastApi.success('Acknowledged'), onError: () => toastApi.error('Could not acknowledge') });

  // Share a revocable public link so both sides see the same record.
  const shareIou = async (d: PersonalDebt) => {
    try {
      const res = await createIouShare.mutateAsync({ debtId: d._id! });
      await Share.share({
        message: `${d.counterparty} — IOU record: ${fmt(d.outstanding ?? d.principal, d.currency || currency)}. View: ${res.url}`,
      });
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || 'Could not create link');
    }
  };

  const smsIou = (d: PersonalDebt) =>
    sendIouLink.mutate(d._id!, {
      onSuccess: () => toastApi.success('Link sent by SMS'),
      onError: (e: any) => toastApi.error(e?.response?.data?.message || 'Could not send SMS'),
    });

  const debtRow = (d: PersonalDebt, mine: boolean) => (
    <Card key={d._id} style={styles.rowCard}>
      <View style={{ flex: 1 }}>
        <Text style={styles.itemTitle}>{d.counterparty}</Text>
        <Text style={styles.itemSub}>
          {mine
            ? (d.direction === 'lent' ? 'They owe you' : 'You owe them')
            : prettyCategory(d.directionFromMyView === 'lent' ? 'lent' : 'borrowed')}
          {d.dueDate ? ` · due ${new Date(d.dueDate).toLocaleDateString()}` : ''}
          {d.shareState === 'disputed' ? ' · disputed' : d.shareState === 'acknowledged' || d.acknowledgedAt || d.acknowledged ? ' · acknowledged' : d.shareState === 'shared' ? ' · link shared' : ''}
        </Text>
        {d.reason ? <Text style={styles.itemSub}>{d.reason}</Text> : null}
      </View>
      <Text style={styles.itemAmount}>{fmt(d.outstanding ?? d.principal, d.currency || currency)}</Text>
      <View style={styles.rowActions}>
        {mine && d.status === 'active' && (
          <>
            <Pressable onPress={() => shareIou(d)} style={styles.miniBtn}>
              <Ionicons name="link" size={13} color={colors.green} />
              <Text style={styles.miniBtnText}>Link</Text>
            </Pressable>
            {d.counterpartyPhone ? (
              <Pressable onPress={() => smsIou(d)} style={styles.miniBtn} disabled={sendIouLink.isPending}>
                <Ionicons name="chatbox-outline" size={13} color={colors.green} />
                <Text style={styles.miniBtnText}>SMS</Text>
              </Pressable>
            ) : null}
          </>
        )}
        {!mine && !d.acknowledgedAt && !d.acknowledged && (
          <Pressable onPress={() => ackDebt(d._id)} style={styles.miniBtn}>
            <Text style={styles.miniBtnText}>Acknowledge</Text>
          </Pressable>
        )}
        <Pressable onPress={() => removeDebt(d)} hitSlop={6}>
          <Ionicons name="trash-outline" size={16} color={colors.muted} />
        </Pressable>
      </View>
    </Card>
  );

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="More" subtitle="Budgets, debts and your next step" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Solo → group bridge */}
        <Card style={styles.bridgeCard}>
          <View style={styles.bridgeIcon}><Ionicons name="people" size={20} color={colors.green} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.bridgeTitle}>Ready to save with others?</Text>
            <Text style={styles.bridgeSub}>Start a chama or join one with a code — your personal records stay yours.</Text>
          </View>
          <Pressable onPress={() => router.push('/browse-chamas')} style={styles.bridgeBtn}>
            <Text style={styles.bridgeBtnText}>Explore</Text>
          </Pressable>
        </Card>
        <Pressable onPress={() => router.push('/(auth)/onboarding?add=1' as any)} style={styles.groupLink}>
          <Ionicons name="add-circle-outline" size={16} color={colors.green} />
          <Text style={styles.groupLinkText}>Create or join a group</Text>
        </Pressable>

        <TrustScoreCard />
        <VerificationCard />
        <GuardianCard />

        {/* Smart Savings Badges & Payees Summary */}
        <Text style={styles.section}>Smart Savings & Payees</Text>
        <Card style={styles.rowCard}>
          <Ionicons name="trophy-outline" size={20} color={colors.green} />
          <View style={{ flex: 1 }}>
            <Text style={styles.itemTitle}>
              {badgesQ.data?.stats?.earnedCount ?? 0} of {badgesQ.data?.stats?.totalCatalog ?? 6} Badges Earned
            </Text>
            <Text style={styles.itemSub}>
              Best streak: {badgesQ.data?.stats?.longestStreak ?? 0} days · {badgesQ.data?.stats?.freezeTokens ?? 0} freeze tokens
            </Text>
          </View>
          <Pressable onPress={() => router.push('/personal/insights' as any)} style={styles.miniBtn}>
            <Text style={styles.miniBtnText}>Insights</Text>
          </Pressable>
        </Card>
        {(payeesQ.data || []).map((p) => (
          <Card key={p._id} style={styles.rowCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemTitle}>{p.payeeName}</Text>
              <Text style={styles.itemSub}>
                {p.payeeType}{p.payeePhone ? ` · ${p.payeePhone}` : ''}{p.payeeAccount ? ` · Acc ${p.payeeAccount}` : ''}
              </Text>
            </View>
            <Pressable onPress={() => deletePayee.mutate(p._id)} hitSlop={6}>
              <Ionicons name="trash-outline" size={16} color={colors.muted} />
            </Pressable>
          </Card>
        ))}

        {/* Budgets */}
        <Text style={styles.section}>Budgets</Text>
        <Pressable style={styles.newBtn} onPress={() => setShowBudgetForm(true)}>
          <Ionicons name="add-circle-outline" size={18} color={colors.green} />
          <Text style={styles.newBtnText}>Set a budget</Text>
        </Pressable>
        {budgets.length === 0 && <Text style={styles.muted}>No budgets — set a monthly ceiling per category.</Text>}
        {budgets.map((b) => {
          const pct = Math.min(100, Number(b.percentUsed ?? Math.round(((Number(b.spent) || 0) / Math.max(Number(b.amount), 1)) * 100)));
          const over = Boolean(b.overBudget) || pct >= 100;
          return (
            <Card key={b._id} style={styles.rowCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{b.isOverall ? 'Overall spending' : prettyCategory(b.category)}</Text>
                <Text style={styles.itemSub}>{b.period} · {fmt(b.spent ?? 0, b.currency || currency)} of {fmt(b.amount, b.currency || currency)}</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${pct}%` }, over && { backgroundColor: colors.red }]} />
                </View>
              </View>
              <Pressable onPress={() => removeBudget(b._id)} hitSlop={6}>
                <Ionicons name="trash-outline" size={16} color={colors.muted} />
              </Pressable>
            </Card>
          );
        })}

        {/* Debts */}
        <Text style={styles.section}>Debts & IOUs</Text>
        <Pressable style={styles.newBtn} onPress={() => setShowDebtForm(true)}>
          <Ionicons name="add-circle-outline" size={18} color={colors.green} />
          <Text style={styles.newBtnText}>Record a debt</Text>
        </Pressable>

        {myDebts.length > 0 && <Text style={styles.subSection}>Yours</Text>}
        {myDebts.map((d) => debtRow(d, true))}

        {debtsWithMe.length > 0 && <Text style={styles.subSection}>With you</Text>}
        {debtsWithMe.map((d) => debtRow(d, false))}

        {myDebts.length === 0 && debtsWithMe.length === 0 && (
          <Card style={styles.empty}><Text style={styles.muted}>No debts tracked. Money a friend owes you belongs here.</Text></Card>
        )}
      </ScrollView>

      {/* Budget sheet */}
      <Modal visible={showBudgetForm} transparent animationType="slide" onRequestClose={() => setShowBudgetForm(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowBudgetForm(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Set a budget</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Pressable style={styles.overallToggle} onPress={() => setBudgetForm({ ...budgetForm, isOverall: !budgetForm.isOverall })}>
                <Ionicons name={budgetForm.isOverall ? 'checkbox' : 'square-outline'} size={20} color={colors.green} />
                <Text style={styles.overallText}>Overall spending (all categories)</Text>
              </Pressable>
              {!budgetForm.isOverall && (
                <>
                  <Text style={styles.fieldLabel}>Category</Text>
                  <View style={styles.chipWrap}>
                    {ENTRY_CATEGORIES.expense.map((c) => (
                      <Pressable key={c} onPress={() => setBudgetForm({ ...budgetForm, category: c })} style={[styles.chip, budgetForm.category === c && styles.chipActive]}>
                        <Text style={[styles.chipText, budgetForm.category === c && styles.chipTextActive]}>{prettyCategory(c)}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              <Text style={styles.fieldLabel}>Period</Text>
              <View style={styles.chipWrap}>
                {(['weekly', 'monthly'] as const).map((p) => (
                  <Pressable key={p} onPress={() => setBudgetForm({ ...budgetForm, period: p })} style={[styles.chip, budgetForm.period === p && styles.chipActive]}>
                    <Text style={[styles.chipText, budgetForm.period === p && styles.chipTextActive]}>{p}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Limit (KES)</Text>
              <TextInput style={styles.input} placeholder="30000" keyboardType="decimal-pad" value={budgetForm.amount} onChangeText={(v) => setBudgetForm({ ...budgetForm, amount: v })} />
              <Pressable style={[styles.primaryBtn, createBudget.isPending && { opacity: 0.6 }]} onPress={submitBudget} disabled={createBudget.isPending}>
                <Text style={styles.primaryBtnText}>{createBudget.isPending ? 'Saving…' : 'Set budget'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Debt sheet */}
      <Modal visible={showDebtForm} transparent animationType="slide" onRequestClose={() => setShowDebtForm(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowDebtForm(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Record a debt</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Direction</Text>
              <View style={styles.chipWrap}>
                {([
                  { v: 'lent', label: 'They owe me' },
                  { v: 'borrowed', label: 'I owe them' },
                ] as const).map((o) => (
                  <Pressable key={o.v} onPress={() => setDebtForm({ ...debtForm, direction: o.v })} style={[styles.chip, debtForm.direction === o.v && styles.chipActive]}>
                    <Text style={[styles.chipText, debtForm.direction === o.v && styles.chipTextActive]}>{o.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Person</Text>
              <TextInput style={styles.input} placeholder="e.g. John" value={debtForm.counterparty} onChangeText={(v) => setDebtForm({ ...debtForm, counterparty: v })} />
              <Text style={styles.fieldLabel}>Their phone (optional — enables SMS link)</Text>
              <TextInput style={styles.input} placeholder="0712 345 678" keyboardType="phone-pad" value={debtForm.counterpartyPhone} onChangeText={(v) => setDebtForm({ ...debtForm, counterpartyPhone: v })} />
              <Text style={styles.fieldLabel}>Amount (KES)</Text>
              <TextInput style={styles.input} placeholder="3000" keyboardType="decimal-pad" value={debtForm.principal} onChangeText={(v) => setDebtForm({ ...debtForm, principal: v })} />
              <Text style={styles.fieldLabel}>What for (optional)</Text>
              <TextInput style={styles.input} placeholder="e.g. Bus fare, stock" value={debtForm.reason} onChangeText={(v) => setDebtForm({ ...debtForm, reason: v })} />
              <Text style={styles.fieldLabel}>Due date (optional)</Text>
              <TextInput style={styles.input} placeholder="YYYY-MM-DD" value={debtForm.dueDate} onChangeText={(v) => setDebtForm({ ...debtForm, dueDate: v })} autoCapitalize="none" />
              <Pressable style={[styles.primaryBtn, createDebt.isPending && { opacity: 0.6 }]} onPress={submitDebt} disabled={createDebt.isPending}>
                <Text style={styles.primaryBtnText}>{createDebt.isPending ? 'Saving…' : 'Save debt'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

// Personal trust score — grade + components once enough history exists,
// otherwise the building checklist. Share produces a public web link.
const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || '').replace(/\/$/, '');

function TrustScoreCard() {
  const styles = useThemedStyles(makeStyles);
  const colors = useAppColors();
  const scoreQ = usePersonalTrustScore();
  const share = useShareTrustScore();
  const revoke = useRevokeTrustShare();
  const doc = scoreQ.data;
  if (!doc) return null;

  const shareUrl = doc.shareToken && WEB_URL ? `${WEB_URL}/personal-trust/${doc.shareToken}` : null;
  const liveShare = Boolean(shareUrl && doc.shareExpiresAt && new Date(doc.shareExpiresAt) > new Date());

  const onShare = async () => {
    try {
      const res = await share.mutateAsync();
      const token = res?.shareToken;
      const url = token && WEB_URL ? `${WEB_URL}/personal-trust/${token}` : null;
      if (!url) {
        toastApi.error('Sharing needs EXPO_PUBLIC_WEB_URL configured');
        return;
      }
      await Share.share({ message: `My Personal Trust Score: ${res?.grade ?? ''} — ${url}`, url });
    } catch (e: any) {
      toastApi.error(e?.message || 'Could not create share link');
    }
  };

  const onRevoke = async () => {
    if (await appConfirm('Revoke share link', 'Anyone with the link will no longer see your score.')) {
      revoke.mutate();
    }
  };

  return (
    <Card style={styles.trustCard}>
      <View style={styles.trustHead}>
        <View style={styles.bridgeIcon}>
          <Ionicons name="shield-checkmark" size={20} color={colors.green} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bridgeTitle}>Personal Trust Score</Text>
          <Text style={styles.bridgeSub}>
            {doc.status === 'ready'
              ? `Grade ${doc.grade} · ${doc.score}/100 · ${doc.overallTier === 'self' ? 'self-reported' : doc.overallTier} evidence`
              : 'Building — keep recording to unlock your score'}
          </Text>
        </View>
        {doc.status === 'ready' && !liveShare && (
          <Pressable onPress={onShare} disabled={share.isPending} style={styles.miniBtn}>
            <Text style={styles.miniBtnText}>{share.isPending ? '…' : 'Share'}</Text>
          </Pressable>
        )}
        {liveShare && (
          <Pressable onPress={onRevoke} disabled={revoke.isPending} style={styles.miniBtn}>
            <Text style={styles.miniBtnText}>Revoke</Text>
          </Pressable>
        )}
      </View>
      {doc.status === 'building' && (doc.checklist || []).length > 0 && (
        <Text style={styles.trustChecklist}>
          {(doc.checklist || []).map((c) => (c === 'days_60' ? '60 days of history' : '10 recorded items')).join(' · ')}
        </Text>
      )}
      <Text style={styles.trustNote}>
        Built from your bills, savings streaks and IOUs. A record of behaviour, not a loan decision.
      </Text>
    </Card>
  );
}

// Person-level verification ladder — accountable identity (phone → device
// → vouched → proven → ID), framed as unlocks. Below L4 nothing proves a
// legal identity, so the copy says so.
function VerificationCard() {
  const styles = useThemedStyles(makeStyles);
  const colors = useAppColors();
  const q = useMyVerification();
  const v = q.data;
  const [idOpen, setIdOpen] = useState(false);
  const [idNumber, setIdNumber] = useState('');
  const [idConsent, setIdConsent] = useState(false);
  const [idBusy, setIdBusy] = useState(false);
  const [idNote, setIdNote] = useState('');
  if (!v) return null;

  const isAdult = v.ageBand !== 'minor';
  const idStatus = (v.identity?.status as string) || 'none';
  const canStartId = isAdult && idStatus !== 'verified';

  const submitIdCheck = async () => {
    setIdBusy(true); setIdNote('');
    try {
      const res = await personalApi.startIdentityCheck(idNumber.trim());
      setIdNote(res?.message || 'Done');
      setIdOpen(false); setIdNumber(''); setIdConsent(false);
      q.refetch();
    } catch (e: any) {
      setIdNote(e?.response?.data?.message || 'Could not start the ID check');
    } finally {
      setIdBusy(false);
    }
  };

  const signals: [string, boolean][] = [
    ['Phone', v.signals?.phoneVerified],
    ['Device', v.signals?.deviceBound],
    ['Vouched', v.workspaceVouched],
    ['ID', v.identity?.status === 'verified'],
  ];

  return (
    <Card style={styles.verCard}>
      <View style={styles.trustHead}>
        <View style={styles.bridgeIcon}>
          <Ionicons name="shield-half" size={20} color={colors.green} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bridgeTitle}>Verification level</Text>
          <Text style={styles.bridgeSub}>
            {v.levelKey} · {v.levelLabel}{v.ageBand === 'minor' ? ' · Junior account' : ''}
          </Text>
        </View>
      </View>
      <View style={styles.signalRow}>
        {signals.map(([label, on]) => (
          <Text key={label} style={[styles.signal, on ? styles.signalOn : styles.signalOff]}>
            {label} {on ? '✓' : '·'}
          </Text>
        ))}
      </View>
      {v.signals?.simSwapStatus === 'swapped' && (
        <Text style={styles.verSimWarn}>
          A recent SIM change was detected on this number. Sensitive actions may ask for extra verification — if this wasn&apos;t you, secure your account.
        </Text>
      )}
      {v.unlocks?.length > 0 && (
        <Text style={styles.verUnlocks}>Unlocks: {v.unlocks.join(' · ')}</Text>
      )}
      {(v.nextSteps || []).slice(0, 3).map((s) => (
        <Text key={s.key} style={styles.verStep}>• {s.label} → {s.unlocks}</Text>
      ))}
      {v.limits?.junior && (
        <Text style={styles.verJunior}>
          Junior accounts can use Personal Space and goals. Loans, payouts, official roles and ID checks need an adult guardian.
        </Text>
      )}
      {canStartId && (
        <View style={{ marginTop: 8 }}>
          {idStatus !== 'none' && (
            <Text style={styles.verIdStatus}>
              ID check: {idStatus.replace(/_/g, ' ')}{v.identity?.failReason ? ` — ${String(v.identity.failReason)}` : ''}
            </Text>
          )}
          {!idOpen ? (
            <Pressable onPress={() => setIdOpen(true)}>
              <Text style={styles.verIdLink}>Verify ID (only when an action needs it)</Text>
            </Pressable>
          ) : (
            <View style={{ gap: 8 }}>
              <Text style={styles.verIdNote}>
                We check your Kenyan ID (8 digits, or 9 for Maisha Namba) against the registry. Your number is not stored — only a one-way hash. A selfie is only requested if risk requires it.
              </Text>
              <TextInput
                style={styles.input}
                value={idNumber}
                onChangeText={(t) => setIdNumber(t.replace(/\D/g, '').slice(0, 9))}
                keyboardType="number-pad"
                placeholder="ID number"
                placeholderTextColor={colors.muted}
                maxLength={9}
              />
              <Pressable style={styles.idConsentRow} onPress={() => setIdConsent((c) => !c)}>
                <Ionicons name={idConsent ? 'checkbox' : 'square-outline'} size={18} color={idConsent ? colors.green : colors.muted} />
                <Text style={styles.idConsentText}>I consent to this ID check and understand it verifies my legal identity.</Text>
              </Pressable>
              <View style={styles.gConsentRow}>
                <Pressable
                  style={[styles.gApproveBtn, (!idConsent || !/^\d{8}(\d)?$/.test(idNumber) || idBusy) && { opacity: 0.5 }]}
                  disabled={!idConsent || !/^\d{8}(\d)?$/.test(idNumber) || idBusy}
                  onPress={submitIdCheck}
                >
                  <Text style={styles.gApproveText}>{idBusy ? 'Checking…' : 'Start check'}</Text>
                </Pressable>
                <Pressable onPress={() => setIdOpen(false)} style={styles.gMiniBtn}>
                  <Text style={styles.gMiniBtnText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          )}
          {!!idNote && <Text style={styles.verIdNote}>{idNote}</Text>}
        </View>
      )}
      <Text style={styles.trustNote}>{v.disclaimer}</Text>
    </Card>
  );
}

// Junior (under-18) guardian consent — the minor invites an adult by phone,
// the guardian approves with an OTP sent to their own number. Guardians see
// monthly totals only, never transaction lines.
function GuardianCard() {
  const styles = useThemedStyles(makeStyles);
  const colors = useAppColors();
  const verQ = useMyVerification();
  const linksQ = useGuardianLinks();
  const { invite, consent, revoke, activity } = useGuardianMutations();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const [totals, setTotals] = useState<Record<string, any>>({});

  const v = verQ.data;
  const links = linksQ.data;
  if (!v || !links) return null;
  const asMinor = links.asMinor || [];
  const asGuardian = links.asGuardian || [];
  const isMinor = v.ageBand === 'minor';
  if (!isMinor && asMinor.length === 0 && asGuardian.length === 0) return null;

  const liveMinor = asMinor.find((l) => l.status === 'active');
  const pendingMinor = asMinor.find((l) => l.status === 'pending');

  const submitInvite = async () => {
    if (!phone.trim()) { toastApi.error('Enter the guardian\'s phone number'); return; }
    try {
      const res = await invite.mutateAsync(phone.trim());
      toastApi.success(res?.message || 'Invite sent');
      setPhone('');
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || 'Could not send invite');
    }
  };

  const submitConsent = async (linkId: string) => {
    if (otp.trim().length !== 6) { toastApi.error('Enter the 6-digit code'); return; }
    try {
      const res = await consent.mutateAsync({ linkId, otpCode: otp.trim() });
      toastApi.success(res?.message || 'Approved');
      setConsentFor(null); setOtp('');
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || 'Incorrect code');
    }
  };

  const submitRevoke = async (linkId: string) => {
    const ok = await appConfirm('Revoke guardian link?', 'Either side can end this consent. Junior limits stay in place until a new guardian approves.', { confirmText: 'Revoke', danger: true });
    if (!ok) return;
    try { await revoke.mutateAsync(linkId); toastApi.success('Link revoked'); }
    catch { toastApi.error('Could not revoke'); }
  };

  const toggleTotals = async (linkId: string) => {
    if (totals[linkId]) { setTotals((t) => ({ ...t, [linkId]: null })); return; }
    try {
      const data = await activity.mutateAsync(linkId);
      setTotals((t) => ({ ...t, [linkId]: data }));
    } catch { toastApi.error('Could not load totals'); }
  };

  const statusChip = (status: string) => (
    <View style={[styles.gStatusChip, status === 'active' ? styles.gStatusActive : styles.gStatusPending]}>
      <Text style={[styles.gStatusText, status === 'active' ? styles.gStatusTextActive : styles.gStatusTextPending]}>{status}</Text>
    </View>
  );

  const renderLink = (l: any, side: 'minor' | 'guardian') => (
    <View key={l._id} style={styles.gLinkRow}>
      <View style={{ flex: 1 }}>
        <View style={styles.gLinkHead}>
          <Text style={styles.gLinkName}>{side === 'minor' ? `Guardian: ${l.otherName}` : `Junior: ${l.otherName}`}</Text>
          {statusChip(l.status)}
        </View>
        <Text style={styles.gLinkSub}>{l.guardianPhone}</Text>
        {side === 'guardian' && l.status === 'pending' && consentFor === l._id && (
          <View style={styles.gConsentRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={otp}
              onChangeText={(t) => setOtp(t.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              placeholder="6-digit code sent to your phone"
              placeholderTextColor={colors.muted}
              maxLength={6}
            />
            <Pressable style={styles.gApproveBtn} onPress={() => submitConsent(l._id)} disabled={consent.isPending}>
              <Text style={styles.gApproveText}>Approve</Text>
            </Pressable>
          </View>
        )}
        {side === 'guardian' && l.status === 'active' && totals[l._id] !== undefined && totals[l._id] !== null && (
          <Text style={styles.gTotals}>
            {totals[l._id]?.month
              ? `This month — in ${fmt(totals[l._id].month.income, totals[l._id].month.currency)} · out ${fmt(totals[l._id].month.expense, totals[l._id].month.currency)} · net ${fmt(totals[l._id].month.net, totals[l._id].month.currency)}`
              : 'No activity recorded yet'}
            {totals[l._id]?.trustScore ? ` · Trust ${totals[l._id].trustScore.grade}` : ''}
            {'\n'}{totals[l._id]?.note}
          </Text>
        )}
      </View>
      <View style={styles.gLinkActions}>
        {side === 'guardian' && l.status === 'pending' && consentFor !== l._id && (
          <Pressable onPress={() => { setConsentFor(l._id); setOtp(''); }} style={styles.gMiniBtn}>
            <Text style={styles.gMiniBtnText}>Approve</Text>
          </Pressable>
        )}
        {side === 'guardian' && l.status === 'active' && (
          <Pressable onPress={() => toggleTotals(l._id)} style={styles.gMiniBtn}>
            <Text style={styles.gMiniBtnText}>{totals[l._id] ? 'Hide' : 'Totals'}</Text>
          </Pressable>
        )}
        {l.status !== 'revoked' && (
          <Pressable onPress={() => submitRevoke(l._id)} style={styles.gMiniBtn}>
            <Text style={[styles.gMiniBtnText, { color: colors.red }]}>Revoke</Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <Card style={styles.verCard}>
      <View style={styles.trustHead}>
        <View style={styles.bridgeIcon}>
          <Ionicons name="people" size={20} color={colors.green} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bridgeTitle}>Guardian</Text>
          <Text style={styles.bridgeSub}>
            Junior accounts need a parent or guardian. They approve by phone and see monthly totals only.
          </Text>
        </View>
      </View>
      <View style={{ gap: 8, marginTop: 10 }}>
        {liveMinor && renderLink(liveMinor, 'minor')}
        {pendingMinor && renderLink(pendingMinor, 'minor')}
        {isMinor && !liveMinor && (
          <View style={styles.gInviteRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="Guardian's phone (e.g. 0712…)"
              placeholderTextColor={colors.muted}
            />
            <Pressable style={styles.gApproveBtn} onPress={submitInvite} disabled={invite.isPending}>
              <Text style={styles.gApproveText}>{pendingMinor ? 'Resend' : 'Invite'}</Text>
            </Pressable>
          </View>
        )}
        {asGuardian.map((l) => renderLink(l, 'guardian'))}
      </View>
    </Card>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 10, paddingBottom: 40 },
  muted: { color: c.muted, fontSize: 13 },
  section: { fontSize: 12, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 12 },
  subSection: { fontSize: 11, fontWeight: '800', color: c.muted, marginTop: 6 },
  trustCard: { marginTop: 4, padding: 14 },
  trustHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trustChecklist: { fontSize: 11, color: colors.green, fontWeight: '700', marginTop: 8 },
  trustNote: { fontSize: 10, color: c.muted, marginTop: 6, lineHeight: 14 },
  verCard: { marginTop: 4, padding: 14 },
  signalRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  signal: { fontSize: 11, fontWeight: '700' },
  signalOn: { color: colors.green },
  signalOff: { color: c.muted },
  verUnlocks: { fontSize: 11, color: c.muted, marginTop: 6 },
  verStep: { fontSize: 11, color: c.ink, marginTop: 4 },
  verJunior: { fontSize: 11, color: '#0369a1', marginTop: 6, fontWeight: '600' },
  verSimWarn: { fontSize: 11, color: '#b45309', marginTop: 6, fontWeight: '600', lineHeight: 15 },
  verIdStatus: { fontSize: 11, color: c.muted, fontWeight: '700', marginTop: 6 },
  verIdLink: { fontSize: 12, fontWeight: '800', color: '#7c3aed', marginTop: 6 },
  verIdNote: { fontSize: 11, color: c.muted, lineHeight: 15 },
  idConsentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 4 },
  idConsentText: { fontSize: 11, color: c.ink, flex: 1, lineHeight: 15 },
  gLinkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: c.paper, borderRadius: 12, padding: 10 },
  gLinkHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gLinkName: { fontSize: 13, fontWeight: '800', color: c.ink, flex: 1 },
  gLinkSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  gStatusChip: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  gStatusActive: { backgroundColor: '#dcfce7' },
  gStatusPending: { backgroundColor: '#fef3c7' },
  gStatusText: { fontSize: 9, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
  gStatusTextActive: { color: '#15803d' },
  gStatusTextPending: { color: '#b45309' },
  gConsentRow: { flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' },
  gApproveBtn: { backgroundColor: colors.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  gApproveText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  gTotals: { fontSize: 11, color: c.muted, marginTop: 6, lineHeight: 15 },
  gLinkActions: { flexDirection: 'row', gap: 6, marginTop: 2 },
  gMiniBtn: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: c.mint },
  gMiniBtnText: { fontSize: 10, fontWeight: '800', color: colors.green },
  gInviteRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  bridgeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  bridgeIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center' },
  bridgeTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  bridgeSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  bridgeBtn: { backgroundColor: colors.green, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
  bridgeBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  groupLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  groupLinkText: { color: colors.green, fontWeight: '700', fontSize: 13 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  newBtnText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  empty: { padding: 16 },
  rowCard: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  miniBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: c.mint },
  miniBtnText: { fontSize: 11, fontWeight: '800', color: colors.green },
  itemTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  itemSub: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  itemAmount: { fontSize: 14, fontWeight: '900', color: c.ink },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: c.mint, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.green, borderRadius: 3 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.42)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10, maxHeight: '85%',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '900', color: c.ink, marginBottom: 8 },
  fieldLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 12, marginBottom: 6 },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12,
    paddingVertical: 10, color: c.ink, backgroundColor: c.paper, fontSize: 14,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, backgroundColor: c.mint },
  chipActive: { backgroundColor: colors.green },
  chipText: { fontSize: 12, fontWeight: '700', color: c.muted },
  chipTextActive: { color: '#fff' },
  primaryBtn: { backgroundColor: colors.green, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 18, marginBottom: 8 },
  primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  overallToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  overallText: { fontSize: 14, fontWeight: '700', color: c.ink, flex: 1 },
});
