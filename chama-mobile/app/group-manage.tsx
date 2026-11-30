import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useMembers } from '../src/features/members/hooks';
import { useGroupManageActions } from '../src/features/groupManage/hooks';
import { useGroupFundDashboard } from '../src/features/groupFund/hooks';
import { canManageMembers } from '../src/permissions/permissions';
import { isValidMpesaPhone } from '../src/features/payments/stkEngine';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

function memberName(member: any): string {
  return member?.user_id?.name || member?.name || member?.user_id?.phone || 'Member';
}

function memberPhone(member: any): string {
  return member?.user_id?.phone || member?.phone || '';
}

export default function GroupManageScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  const canManage = canManageMembers(role, type);

  const membersQuery = useMembers();
  const fundQuery = useGroupFundDashboard(canManage);
  const actions = useGroupManageActions();

  const [phone, setPhone] = useState('');
  const [target, setTarget] = useState('');
  const [endDate, setEndDate] = useState('');

  const members = (membersQuery.data || []).filter((m: any) => m.status === 'active');
  const fundTarget = Number(fundQuery.data?.totals?.target ?? 0);

  const err = (titleKey: string) => (e: any) =>
    appAlert(t(titleKey), e?.response?.data?.message || e?.message || t('tryAgain'));

  const validPhone = () => {
    if (!isValidMpesaPhone(phone)) {
      appAlert(t('invalidPhone'), t('validPhone'));
      return false;
    }
    return true;
  };

  const addDirectly = () => {
    if (!validPhone()) return;
    actions.addByPhone.mutate(phone.trim(), {
      onSuccess: () => { setPhone(''); appAlert(t('memberAdded'), ''); },
      onError: err('errAddMember'),
    });
  };

  const sendInvite = () => {
    if (!validPhone()) return;
    actions.inviteByPhone.mutate({ phone: phone.trim() }, {
      onSuccess: () => { setPhone(''); appAlert(t('inviteSent'), ''); },
      onError: err('errInvite'),
    });
  };

  const toggleRole = (member: any) => {
    const next = member.role === 'co_organizer' ? 'member' : 'co_organizer';
    actions.setRole.mutate(
      { memberId: String(member._id || member.id), role: next },
      { onSuccess: () => appAlert(t('roleUpdated'), ''), onError: err('errRole') }
    );
  };

  const remove = (member: any) => {
    appAlert(
      t('removeConfirmTitle'),
      t('removeConfirmBody', { name: memberName(member) }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('removeMember'),
          style: 'destructive',
          onPress: () =>
            actions.removeMember.mutate(String(member._id || member.id), {
              onSuccess: () => appAlert(t('memberRemoved'), ''),
              onError: err('errRemove'),
            }),
        },
      ]
    );
  };

  const saveTarget = () => {
    const amount = Number(target);
    if (!Number.isFinite(amount) || amount < 0) {
      appAlert(t('errAmount'), t('expenseAmountPositive'));
      return;
    }
    actions.updateFundDetails.mutate({ target_amount: amount }, {
      onSuccess: () => { setTarget(''); appAlert(t('targetSaved'), ''); },
      onError: err('errTarget'),
    });
  };

  const sendReminders = () => {
    actions.sendReminders.mutate(undefined, {
      onSuccess: (res: any) => {
        const sent = res?.data?.sent ?? res?.sent;
        appAlert(t('remindersSentTitle'), sent !== undefined ? t('remindersSentBody', { count: sent }) : '');
      },
      onError: err('errReminders'),
    });
  };

  const extend = () => {
    const value = endDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      appAlert(t('invalidDate'), t('extendDateHint'));
      return;
    }
    actions.extendFund.mutate(value, {
      onSuccess: () => { setEndDate(''); appAlert(t('fundExtended'), ''); },
      onError: err('errExtend'),
    });
  };

  if (!canManage) {
    return (
      <Screen>
        <ScreenHeader title={t('groupManageTitle')} subtitle={t('groupManageSub')} />
        <EmptyState icon="lock-closed-outline" title={t('organizersOnly')} description={t('manageOrganizerOnly')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={t('groupManageTitle')} subtitle={t('groupManageSub')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={membersQuery.isRefetching || fundQuery.isRefetching}
              onRefresh={async () => { await Promise.all([membersQuery.refetch(), fundQuery.refetch()]); }}
              tintColor={colors.green}
            />
          }
        >
          {/* Add / invite member */}
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{t('addOrInvite')}</Text>
            <TextInput
              style={styles.input}
              placeholder={t('invitePhonePlaceholder')}
              placeholderTextColor={colors.muted}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />
            <View style={styles.actionRow}>
              <Pressable
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.rowPressed]}
                onPress={addDirectly}
                disabled={actions.addByPhone.isPending}
              >
                <Text style={styles.secondaryBtnText}>{actions.addByPhone.isPending ? '…' : t('addDirectly')}</Text>
              </Pressable>
              <PrimaryButton
                title={actions.inviteByPhone.isPending ? '…' : t('sendInvite')}
                onPress={sendInvite}
              />
            </View>
          </Card>

          {/* Fund controls */}
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{t('fundControls')}</Text>
            <Text style={styles.hint}>
              {fundTarget > 0 ? t('currentTarget', { amount: formatKes(fundTarget) }) : t('noTargetSet')}
            </Text>
            <TextInput
              style={styles.input}
              placeholder={t('fundTargetLabel')}
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
              value={target}
              onChangeText={setTarget}
            />
            <PrimaryButton
              title={actions.updateFundDetails.isPending ? '…' : t('saveTarget')}
              onPress={saveTarget}
            />
            <View style={styles.divider} />
            <TextInput
              style={styles.input}
              placeholder={t('extendEndLabel')}
              placeholderTextColor={colors.muted}
              value={endDate}
              onChangeText={setEndDate}
              autoCapitalize="none"
            />
            <View style={styles.actionRow}>
              <Pressable
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.rowPressed]}
                onPress={extend}
                disabled={actions.extendFund.isPending}
              >
                <Text style={styles.secondaryBtnText}>{actions.extendFund.isPending ? '…' : t('extendFund')}</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.rowPressed]}
                onPress={sendReminders}
                disabled={actions.sendReminders.isPending}
              >
                <Ionicons name="notifications-outline" size={16} color={colors.green} />
                <Text style={styles.secondaryBtnText}>
                  {actions.sendReminders.isPending ? '…' : t('sendReminders')}
                </Text>
              </Pressable>
            </View>
          </Card>

          {/* Members */}
          <Text style={styles.listLabel}>{t('members')} · {members.length}</Text>
          <Card style={styles.listCard}>
            {membersQuery.isLoading ? (
              <>
                <LoadingSkeleton width="100%" height={56} />
                <LoadingSkeleton width="100%" height={56} />
              </>
            ) : members.length === 0 ? (
              <EmptyState icon="people-outline" title={t('noMembersTitle')} description={t('noMembersDesc')} />
            ) : (
              members.map((member: any, idx: number) => {
                const isOrganizer = member.role === 'organizer';
                const mid = String(member._id || member.id);
                return (
                  <View key={mid}>
                    <View style={styles.memberRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberName}>{memberName(member)}</Text>
                        <Text style={styles.memberMeta}>
                          {memberPhone(member) ? `${memberPhone(member)} · ` : ''}{member.role === 'co_organizer' ? t('roleCoOrganizer') : member.role === 'organizer' ? t('roleOrganizer') : t('roleMember')}
                        </Text>
                      </View>
                      {!isOrganizer && (
                        <View style={styles.memberActions}>
                          <Pressable
                            style={styles.iconAction}
                            onPress={() => toggleRole(member)}
                            disabled={actions.setRole.isPending}
                            accessibilityRole="button"
                          >
                            <Ionicons
                              name={member.role === 'co_organizer' ? 'star-outline' : 'star'}
                              size={18}
                              color={colors.green}
                            />
                          </Pressable>
                          <Pressable
                            style={styles.iconAction}
                            onPress={() => remove(member)}
                            disabled={actions.removeMember.isPending}
                            accessibilityRole="button"
                          >
                            <Ionicons name="person-remove-outline" size={18} color={colors.red} />
                          </Pressable>
                        </View>
                      )}
                    </View>
                    {idx < members.length - 1 && <View style={styles.rowDivider} />}
                  </View>
                );
              })
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 36 },
  sectionCard: { gap: 10 },
  sectionTitle: { color: c.ink, fontSize: 16, fontWeight: '900' },
  hint: { color: c.muted, fontSize: 12 },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    backgroundColor: c.paper, color: c.ink,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
  },
  actionRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    backgroundColor: c.white, paddingVertical: 11, paddingHorizontal: 16,
  },
  secondaryBtnText: { color: c.green, fontSize: 14, fontWeight: '800' },
  rowPressed: { opacity: 0.85 },
  divider: { height: 1, backgroundColor: c.line, marginVertical: 4 },
  listLabel: {
    color: c.muted, fontSize: 12, fontWeight: '800',
    letterSpacing: 1, paddingLeft: 4,
  },
  listCard: { overflow: 'hidden' },
  memberRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 16, minHeight: 56, gap: 10,
  },
  memberName: { color: c.ink, fontSize: 15, fontWeight: '800' },
  memberMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  memberActions: { flexDirection: 'row', gap: 6 },
  iconAction: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center',
  },
  rowDivider: { height: 1, backgroundColor: c.line, marginLeft: 16 },
}));
