import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import { useAuth } from '../src/auth/AuthContext';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useMembers } from '../src/features/members/hooks';
import { useContributionPlans } from '../src/features/contributions/hooks';
import { useGroupSettings } from '../src/features/groupSettings/hooks';
import { useUpdateMyRsvp } from '../src/features/groupSchedule/hooks';
import { RsvpStatus } from '../src/features/groupSchedule/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { I18nKey } from '../src/constants/i18n';
import { ThemeTokens } from '../src/theme/tokens';

const RSVP_OPTIONS: { value: RsvpStatus; icon: string; labelKey: I18nKey }[] = [
  { value: 'going', icon: 'checkmark-circle-outline', labelKey: 'rsvpGoing' },
  { value: 'maybe', icon: 'help-circle-outline', labelKey: 'rsvpMaybe' },
  { value: 'declined', icon: 'close-circle-outline', labelKey: 'rsvpDeclined' },
];

function memberUserId(member: any): string {
  const uid = member?.user_id;
  return String(typeof uid === 'object' && uid ? uid._id || uid.id : uid || '');
}

function memberName(member: any, index: number): string {
  const uid = member?.user_id;
  if (typeof uid === 'object' && uid) return uid.name || uid.phone || `Member ${index + 1}`;
  return member?.name || member?.user?.name || `Member ${index + 1}`;
}

function formatDate(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function rsvpLabel(status: string | null | undefined, t: (k: I18nKey) => string): string {
  if (status === 'going') return t('rsvpGoing');
  if (status === 'maybe') return t('rsvpMaybe');
  if (status === 'declined') return t('rsvpCantMakeIt');
  return '';
}

export default function GroupScheduleScreen() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { type } = useWorkspace();

  const membersQuery = useMembers();
  const plansQuery = useContributionPlans();
  const groupQuery = useGroupSettings(type === 'contribution-group');
  const rsvpMutation = useUpdateMyRsvp();

  const members = (membersQuery.data || []).filter((m: any) => m.status === 'active');
  const myId = String(user?._id || user?.id || '');
  const myMembership = members.find((m: any) => memberUserId(m) === myId);
  const myRsvp = (myMembership as any)?.rsvp_status || null;

  const counts = members.reduce(
    (acc: Record<string, number>, m: any) => {
      const s = m?.rsvp_status;
      if (s) acc[s] = (acc[s] || 0) + 1;
      return acc;
    },
    { going: 0, maybe: 0, declined: 0 }
  );

  const group = groupQuery.data;
  const plans = Array.isArray(plansQuery.data) ? plansQuery.data : [];
  const activePlan = plans.find((p: any) => p.status === 'active') || plans[0] || null;

  const respond = (status: RsvpStatus) => {
    rsvpMutation.mutate(status, {
      onSuccess: async () => {
        try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
        appAlert(t('rsvpSaved'), rsvpLabel(status, t));
      },
      onError: (e: any) =>
        appAlert(t('errRsvp'), e?.response?.data?.message || e?.message || t('tryAgain')),
    });
  };

  const orderedMembers = [...members].sort((a: any, b: any) => {
    const da = new Date(a.joined_at || a.createdAt || 0).getTime();
    const db = new Date(b.joined_at || b.createdAt || 0).getTime();
    return da - db;
  });

  const isLoading = membersQuery.isLoading || plansQuery.isLoading || groupQuery.isLoading;

  return (
    <Screen>
      <ScreenHeader title={t('scheduleTitle')} subtitle={t('scheduleSub')} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={membersQuery.isRefetching || plansQuery.isRefetching || groupQuery.isRefetching}
            onRefresh={async () => {
              await Promise.all([membersQuery.refetch(), plansQuery.refetch(), groupQuery.refetch()]);
            }}
            tintColor={colors.green}
          />
        }
      >
        {isLoading ? (
          <>
            <Card><LoadingSkeleton width="100%" height={140} /></Card>
            <Card><LoadingSkeleton width="100%" height={180} /></Card>
          </>
        ) : (
          <>
            {/* Event details */}
            <Card style={styles.eventCard}>
              <View style={styles.eventHeader}>
                <View style={styles.eventIcon}>
                  <Ionicons name="calendar" size={22} color={colors.white} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.eventTitle}>{t('mainEvent')}</Text>
                  <Text style={styles.eventMeta}>
                    {group?.event_date
                      ? formatDate(group.event_date)
                      : t('noEventDate')}
                  </Text>
                </View>
              </View>
              {group?.location ? (
                <View style={styles.eventLocation}>
                  <Ionicons name="location-outline" size={14} color={colors.muted} />
                  <Text style={styles.eventLocationText}>{group.location}</Text>
                </View>
              ) : null}

              {/* RSVP */}
              <Text style={styles.rsvpLabel}>{t('rsvpQuestion')}</Text>
              <View style={styles.rsvpRow}>
                {RSVP_OPTIONS.map((opt) => {
                  const active = myRsvp === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      style={[styles.rsvpBtn, active && styles.rsvpBtnActive]}
                      onPress={() => respond(opt.value)}
                      disabled={rsvpMutation.isPending}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Ionicons
                        name={opt.icon as any}
                        size={16}
                        color={active ? colors.white : colors.green}
                      />
                      <Text style={[styles.rsvpBtnText, active && styles.rsvpBtnTextActive]}>
                        {t(opt.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.rsvpCounts}>
                <Text style={styles.rsvpCount}>
                  <Text style={{ color: colors.green }}>{counts.going}</Text> {t('rsvpGoing').toLowerCase()}
                </Text>
                <Text style={styles.rsvpCount}>
                  <Text style={{ color: colors.orange }}>{counts.maybe}</Text> {t('rsvpMaybe').toLowerCase()}
                </Text>
                <Text style={styles.rsvpCount}>
                  <Text style={{ color: colors.red }}>{counts.declined}</Text> {t('rsvpDeclined').toLowerCase()}
                </Text>
              </View>
            </Card>

            {/* Contribution plan summary */}
            <Card style={styles.planCard}>
              <Text style={styles.planTitle}>{t('moneyPlanTitle')}</Text>
              {activePlan ? (
                <View style={styles.planGrid}>
                  <View style={styles.planStat}>
                    <Text style={styles.planStatLabel}>{t('planFrequency')}</Text>
                    <Text style={styles.planStatValue}>
                      {String(activePlan.frequency || activePlan.interval || 'one_time')}
                    </Text>
                  </View>
                  <View style={styles.planStat}>
                    <Text style={styles.planStatLabel}>{t('planAmount')}</Text>
                    <Text style={styles.planStatValue}>
                      {Number(activePlan.amount ?? activePlan.expected_amount) > 0
                        ? formatKes(Number(activePlan.amount ?? activePlan.expected_amount))
                        : t('freeWill')}
                    </Text>
                  </View>
                  <View style={styles.planStat}>
                    <Text style={styles.planStatLabel}>{t('planStart')}</Text>
                    <Text style={styles.planStatValue}>{formatDate(activePlan.start_date) || '—'}</Text>
                  </View>
                </View>
              ) : (
                <Text style={styles.planEmpty}>{t('noActivePlan')}</Text>
              )}
            </Card>

            {/* Member attendance */}
            <Text style={styles.listLabel}>{t('memberAttendance')} · {orderedMembers.length}</Text>
            <Card style={styles.listCard}>
              {orderedMembers.length === 0 ? (
                <EmptyState icon="people-outline" title={t('noMembersTitle')} description={t('noMembersDesc')} />
              ) : (
                orderedMembers.map((member: any, idx: number) => {
                  const status = member?.rsvp_status || null;
                  return (
                    <View key={String(member._id || member.id || idx)}>
                      <View style={styles.memberRow}>
                        <View style={styles.memberIndex}>
                          <Text style={styles.memberIndexText}>#{idx + 1}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.memberName}>{memberName(member, idx)}</Text>
                          {(member.joined_at || member.createdAt) ? (
                            <Text style={styles.memberMeta}>
                              {t('joinedOn', { date: formatDate(member.joined_at || member.createdAt) })}
                            </Text>
                          ) : null}
                        </View>
                        {status ? (
                          <View style={[styles.rsvpBadge, status === 'going' && styles.badgeGoing, status === 'maybe' && styles.badgeMaybe, status === 'declined' && styles.badgeDeclined]}>
                            <Text style={[styles.rsvpBadgeText, status === 'going' && styles.badgeGoingText, status === 'maybe' && styles.badgeMaybeText, status === 'declined' && styles.badgeDeclinedText]}>
                              {rsvpLabel(status, t)}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {idx < orderedMembers.length - 1 && <View style={styles.rowDivider} />}
                    </View>
                  );
                })
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 36 },
  eventCard: { gap: 14, backgroundColor: '#14532d', borderColor: '#14532d' },
  eventHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eventIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: c.green, alignItems: 'center', justifyContent: 'center',
  },
  eventTitle: { color: c.white, fontSize: 17, fontWeight: '900' },
  eventMeta: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 2 },
  eventLocation: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eventLocationText: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '700' },
  rsvpLabel: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '800' },
  rsvpRow: { flexDirection: 'row', gap: 8 },
  rsvpBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 12,
    paddingVertical: 11,
  },
  rsvpBtnActive: { backgroundColor: c.white },
  rsvpBtnText: { color: c.white, fontSize: 13, fontWeight: '800' },
  rsvpBtnTextActive: { color: c.green },
  rsvpCounts: { flexDirection: 'row', gap: 16 },
  rsvpCount: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '700' },
  planCard: { gap: 10 },
  planTitle: { color: c.ink, fontSize: 15, fontWeight: '900' },
  planGrid: { flexDirection: 'row', gap: 8 },
  planStat: {
    flex: 1, backgroundColor: c.paper, borderRadius: 12, padding: 10,
  },
  planStatLabel: { color: c.muted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  planStatValue: { color: c.ink, fontSize: 14, fontWeight: '900', marginTop: 4, textTransform: 'capitalize' },
  planEmpty: { color: c.muted, fontSize: 13 },
  listLabel: {
    color: c.muted, fontSize: 12, fontWeight: '800',
    letterSpacing: 1, paddingLeft: 4,
  },
  listCard: { overflow: 'hidden' },
  memberRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 16, minHeight: 56, gap: 12,
  },
  memberIndex: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center',
  },
  memberIndexText: { color: c.muted, fontSize: 11, fontWeight: '900' },
  memberName: { color: c.ink, fontSize: 15, fontWeight: '800' },
  memberMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  rsvpBadge: { borderRadius: 100, paddingVertical: 4, paddingHorizontal: 10 },
  badgeGoing: { backgroundColor: `${colors.green}18` },
  badgeMaybe: { backgroundColor: `${colors.orange}18` },
  badgeDeclined: { backgroundColor: `${colors.red}18` },
  rsvpBadgeText: { fontSize: 11, fontWeight: '900' },
  badgeGoingText: { color: colors.green },
  badgeMaybeText: { color: colors.orange },
  badgeDeclinedText: { color: colors.red },
  rowDivider: { height: 1, backgroundColor: c.line, marginLeft: 16 },
}));
