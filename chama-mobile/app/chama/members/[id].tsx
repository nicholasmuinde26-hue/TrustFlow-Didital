import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../src/auth/AuthContext';
import { useWorkspace } from '../../../src/workspace/WorkspaceContext';
import api, { unwrap } from '../../../src/api/client';
import { membersApi } from '../../../src/features/members/api';
import { toastApi } from '../../../src/components/DialogHost';
import ScreenHeader from '../../../src/components/ScreenHeader';
import ListItem from '../../../src/components/ListItem';
import SectionHeader from '../../../src/components/SectionHeader';
import { LoadingSkeleton } from '../../../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Label, Screen, Value, themedSheet } from '../../../src/components/ui';
import EmptyState from '../../../src/components/EmptyState';
import { useI18n } from '../../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../../src/theme/tokens';

export default function MemberDetailScreen() {
  const { t } = useI18n();
  const { workspace, user } = useAuth();
  const { type: workspaceType } = useWorkspace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workspaceId = workspace?._id || workspace?.id;
  const memberId = id;

  const memberQuery = useQuery({
    queryKey: ['member', workspaceId, memberId],
    enabled: Boolean(workspaceId && memberId),
    queryFn: async () => {
      // No single-member endpoint — find it in the workspace roster.
      const base = workspaceType === 'contribution-group' ? '/contribution-groups' : '/chamas';
      const res = unwrap<any>(await api.get(`${base}/${workspaceId}/members`));
      const list = Array.isArray(res) ? res : res?.members || res?.data || [];
      return list.find((m: any) => String(m._id || m.id) === String(memberId)) || null;
    },
    staleTime: 30_000,
  });

  const member = memberQuery.data;
  const memberName = member?.user_id?.name || member?.name || t('memberFallback');
  const memberPhone = member?.user_id?.phone || member?.phone || '';
  const memberRole = member?.role || t('memberFallback');
  const memberStatus = member?.status || 'active';

  // ── Vouching (verification L2) — chamas only ─────────────────────────
  const isChama = workspaceType !== 'contribution-group';
  const subjectUserId = member?.user_id?._id || member?.user_id || member?.userId;
  const isSelf = Boolean(user?._id) && String(subjectUserId) === String(user?._id);
  const [vouchBusy, setVouchBusy] = useState(false);

  const vouchesQuery = useQuery({
    queryKey: ['member-attestations', workspaceId, memberId],
    queryFn: () => membersApi.listAttestations(String(workspaceId), String(memberId)),
    enabled: Boolean(workspaceId && memberId && isChama && member),
    staleTime: 30_000,
  });
  const vouches: any[] = Array.isArray(vouchesQuery.data) ? vouchesQuery.data : [];
  const liveVouches = vouches.filter((v) => v.live);
  const myVouch = vouches.find((v) => v.live && String(v.attesterUserId) === String(user?._id));

  const handleVouch = async () => {
    setVouchBusy(true);
    try {
      const res: any = await membersApi.attest(String(workspaceId), String(memberId));
      const label = res?.subjectLevelLabel;
      toastApi.success(label ? `Vouched — ${label} in this group` : 'Vouched for this member');
      vouchesQuery.refetch();
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || e?.message || 'Could not vouch');
    } finally {
      setVouchBusy(false);
    }
  };

  const handleRevokeVouch = async (attestationId: string) => {
    try {
      await membersApi.revokeAttestation(String(workspaceId), attestationId);
      toastApi.success('Vouch revoked');
      vouchesQuery.refetch();
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || e?.message || 'Could not revoke');
    }
  };

  const handleCall = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    if (memberPhone) {
      Linking.openURL(`tel:${memberPhone}`);
    }
  };

  const handleMessage = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    if (memberPhone) {
      Linking.openURL(`sms:${memberPhone}`);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('memberDetails')} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={memberQuery.isRefetching}
            onRefresh={() => { memberQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {memberQuery.isLoading ? (
          <Card style={styles.profileCard}>
            <View style={styles.avatarPlaceholder} />
            <LoadingSkeleton width={150} height={20} style={{ marginTop: 12 }} />
            <LoadingSkeleton width={100} height={14} style={{ marginTop: 8 }} />
          </Card>
        ) : memberQuery.isError ? (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorText}>{t('memberLoadError')}</Text>
          </Card>
        ) : !member ? (
          <EmptyState
            icon="person-outline"
            title={t('memberNotFound')}
            description={t('memberNotFoundDesc')}
          />
        ) : (
          <>
            {/* Profile Card */}
            <Card style={styles.profileCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {memberName.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <Text style={styles.name}>{memberName}</Text>
              <Text style={styles.phone}>{memberPhone || t('noPhone')}</Text>
              <View style={styles.badges}>
                <View style={[styles.badge, styles.roleBadge]}>
                  <Text style={styles.badgeText}>{memberRole}</Text>
                </View>
                <View style={[styles.badge, memberStatus === 'active' ? styles.activeBadge : styles.inactiveBadge]}>
                  <Text style={styles.badgeText}>{memberStatus}</Text>
                </View>
              </View>
            </Card>

            {/* Contact Actions */}
            <SectionHeader label={t('contact')} />
            <Card style={styles.contactCard}>
              <View style={styles.contactActions}>
                <Pressable
                  style={styles.contactButton}
                  onPress={handleCall}
                  disabled={!memberPhone}
                  accessibilityRole="button"
                  accessibilityLabel={t('callMemberA11y')}
                >
                  <Ionicons name="call-outline" size={20} color={memberPhone ? colors.green : colors.muted} />
                  <Text style={[styles.contactButtonText, !memberPhone && styles.contactButtonTextDisabled]}>
                    {t('call')}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.contactButton}
                  onPress={handleMessage}
                  disabled={!memberPhone}
                  accessibilityRole="button"
                  accessibilityLabel={t('messageMemberA11y')}
                >
                  <Ionicons name="chatbubble-outline" size={20} color={memberPhone ? colors.green : colors.muted} />
                  <Text style={[styles.contactButtonText, !memberPhone && styles.contactButtonTextDisabled]}>
                    {t('message')}
                  </Text>
                </Pressable>
              </View>
            </Card>

            {/* Vouches — verification L2 */}
            {isChama && memberStatus !== 'removed' && (
              <>
                <SectionHeader label={t('vouchesTitle')} />
                <Card style={styles.vouchCard}>
                  <Text style={styles.vouchDesc}>
                    {liveVouches.length === 0
                      ? t('vouchesEmpty')
                      : `${liveVouches.length} · ${t('vouchesCount', { n: liveVouches.length })}`}
                  </Text>
                  {!isSelf && memberStatus === 'active' && !myVouch && (
                    <Pressable
                      style={styles.vouchBtn}
                      onPress={handleVouch}
                      disabled={vouchBusy}
                      accessibilityRole="button"
                    >
                      {vouchBusy
                        ? <ActivityIndicator size="small" color="#fff" />
                        : <Ionicons name="ribbon-outline" size={16} color="#fff" />}
                      <Text style={styles.vouchBtnText}>{vouchBusy ? t('vouchBusy') : t('vouchCta')}</Text>
                    </Pressable>
                  )}
                  {!isSelf && memberStatus === 'active' && myVouch && (
                    <Pressable style={styles.vouchRevoke} onPress={() => handleRevokeVouch(myVouch._id)}>
                      <Text style={styles.vouchRevokeText}>{t('vouchRevokeMine')}</Text>
                    </Pressable>
                  )}
                  {vouchesQuery.isLoading ? (
                    <ActivityIndicator size="small" color={colors.muted} style={{ marginTop: 10 }} />
                  ) : vouches.length > 0 ? (
                    <View style={styles.vouchList}>
                      {vouches.map((v) => (
                        <View key={v._id} style={styles.vouchRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.vouchName}>
                              {v.attesterName}
                              {String(v.attesterUserId) === String(user?._id) ? ' (you)' : ''}
                            </Text>
                            <Text style={styles.vouchMeta}>
                              {v.attesterRole || 'member'}{v.source === 'kyc_migration' ? ` · ${t('vouchFromKyc')}` : ''}
                            </Text>
                          </View>
                          <Text style={[styles.vouchState, v.live ? styles.vouchLive : styles.vouchRevoked]}>
                            {v.live ? t('vouchLive') : t('vouchRevoked')}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </Card>
              </>
            )}

            {/* Contribution Summary */}
            <SectionHeader label={t('svcContributions')} />
            <Card style={styles.summaryCard}>
              <Label>{t('totalContributed')}</Label>
              <Value>
                {formatKes(member.contributions?.total || member.total_contributions || 0)}
              </Value>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('lastPayment')}</Text>
                  <Text style={styles.summaryValue}>
                    {member.contributions?.last_payment_date
                      ? new Date(member.contributions.last_payment_date).toLocaleDateString('en-KE')
                      : t('never')}
                  </Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{t('arrearsLabel')}</Text>
                  <Text style={[styles.summaryValue, member.contributions?.arrears > 0 && styles.arrears]}>
                    {formatKes(member.contributions?.arrears || 0)}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Beneficiaries */}
            <SectionHeader label={t('beneficiaries')} />
            <Card style={styles.listCard}>
              {member.beneficiaries && member.beneficiaries.length > 0 ? (
                member.beneficiaries.map((beneficiary: any, index: number) => (
                  <ListItem
                    key={beneficiary._id || index}
                    title={beneficiary.name || t('unknown')}
                    subtitle={beneficiary.relationship || t('dependent')}
                    icon="heart-outline"
                    iconColor={colors.green}
                  />
                ))
              ) : (
                <EmptyState
                  icon="heart-outline"
                  title={t('noBeneficiariesShort')}
                  description={t('noBeneficiariesMemberDesc')}
                  style={{ padding: 24 }}
                />
              )}
            </Card>

            {/* Membership Info */}
            <SectionHeader label={t('membershipInfo')} />
            <Card style={styles.infoCard}>
              <ListItem
                title={t('joinedDate')}
                subtitle={member.joined_at ? new Date(member.joined_at).toLocaleDateString('en-KE') : t('unknown')}
                icon="calendar-outline"
                iconColor={colors.muted}
                showChevron={false}
              />
              <ListItem
                title={t('payoutPosition')}
                subtitle={member.payout_position ? t('positionN', { n: member.payout_position }) : t('notAssigned')}
                icon="list-outline"
                iconColor={colors.muted}
                showChevron={false}
              />
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 24,
  },
  vouchCard: { padding: 14, gap: 10 },
  vouchDesc: { fontSize: 12, color: c.muted, lineHeight: 17 },
  vouchBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: colors.green, borderRadius: 12, paddingVertical: 10,
  },
  vouchBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  vouchRevoke: { alignItems: 'center', paddingVertical: 8 },
  vouchRevokeText: { color: c.muted, fontSize: 12, fontWeight: '700' },
  vouchList: { marginTop: 4, borderTopWidth: 1, borderTopColor: c.line },
  vouchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  vouchName: { fontSize: 13, fontWeight: '800', color: c.ink },
  vouchMeta: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  vouchState: { fontSize: 10, fontWeight: '900', textTransform: 'uppercase' },
  vouchLive: { color: colors.green },
  vouchRevoked: { color: c.muted },
  profileCard: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 24,
    backgroundColor: c.line,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 24,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: c.green,
    fontSize: 26,
    fontWeight: '900',
  },
  name: {
    color: c.ink,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 12,
  },
  phone: {
    color: c.muted,
    fontSize: 15,
    marginTop: 4,
  },
  badges: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 100,
  },
  roleBadge: {
    backgroundColor: c.mint,
  },
  activeBadge: {
    backgroundColor: c.mint,
  },
  inactiveBadge: {
    backgroundColor: c.line,
  },
  badgeText: {
    color: c.green,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  contactCard: {
    padding: 16,
  },
  contactActions: {
    flexDirection: 'row',
    gap: 12,
  },
  contactButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: c.paper,
  },
  contactButtonText: {
    color: c.green,
    fontSize: 14,
    fontWeight: '700',
  },
  contactButtonTextDisabled: {
    color: c.muted,
  },
  summaryCard: {
    padding: 16,
    gap: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryItem: {
    flex: 1,
  },
  summaryLabel: {
    color: c.muted,
    fontSize: 12,
    marginBottom: 4,
  },
  summaryValue: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  arrears: {
    color: c.red,
  },
  listCard: {
    overflow: 'hidden',
  },
  infoCard: {
    overflow: 'hidden',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  errorText: {
    color: c.red,
    fontSize: 14,
    fontWeight: '700',
  },
}));
