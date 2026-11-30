import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, EmptyNote, Pill, money } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

const ROLE_ORDER = ['chairperson', 'treasurer', 'secretary', 'member'];
const ASSIGNABLE_ROLES = ['chairperson', 'treasurer', 'secretary', 'member'];

// Member directory for officials: roles, status, and the chairperson-only
// controls (role change, suspend/remove) behind the desk PIN.
export default function LeadershipMembersScreen() {
  const { t } = useI18n();
  const { activeWorkspace, role: myRole } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'officials' | 'members'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const membersQuery = useQuery({
    queryKey: ['leadership-members-full', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      // members-overview carries governance health but no member list —
      // the directory itself comes from the plain members endpoint.
      try {
        return await leadershipApi.getMembers(workspaceId!);
      } catch {
        return leadershipApi.getMembersOverview(workspaceId!);
      }
    },
  });

  const raw = membersQuery.data;
  const list: any[] = useMemo(() => {
    const arr = Array.isArray(raw) ? raw : raw?.members || raw?.data || [];
    return arr.map((m: any) => ({
      ...m,
      id: m._id || m.id,
      name: m.name || m.user_id?.name || [m.user_id?.first_name, m.user_id?.last_name].filter(Boolean).join(' ') || 'Member',
      phone: m.phone || m.user_id?.phone || '',
      memberRole: m.role || m.member_role || 'member',
      memberStatus: m.status || 'active',
    }));
  }, [raw]);

  const filtered = list.filter((m) => {
    if (filter === 'officials') return ROLE_ORDER.indexOf(m.memberRole) < 3;
    if (filter === 'members') return m.memberRole === 'member';
    return true;
  }).sort((a, b) => {
    const ra = ROLE_ORDER.indexOf(a.memberRole);
    const rb = ROLE_ORDER.indexOf(b.memberRole);
    if (ra !== rb) return ra - rb;
    return String(a.name).localeCompare(String(b.name));
  });

  const officials = list.filter((m) => ROLE_ORDER.indexOf(m.memberRole) < 3);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['leadership-members-full', workspaceId] });
  const isChair = myRole === 'chairperson';

  const changeRole = (m: any, newRole: string) => {
    appAlert(t('changeRole'), t('changeRoleQ', { name: m.name, role: newRole }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('confirm'),
        onPress: async () => {
          try {
            await leadershipApi.setMemberRole(workspaceId!, m.id, newRole);
            appAlert(t('success'), t('roleUpdated'));
            refresh();
          } catch (e: any) {
            appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
          }
        },
      },
    ]);
  };

  const setStatus = (m: any, status: 'suspended' | 'removed' | 'active') => {
    const verb = status === 'suspended' ? t('suspend') : status === 'removed' ? t('remove') : t('reactivate');
    appAlert(verb, t('memberStatusQ', { name: m.name, action: verb.toLowerCase() }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: verb,
        style: status === 'removed' ? 'destructive' : 'default',
        onPress: async () => {
          try {
            await leadershipApi.setMemberStatus(workspaceId!, m.id, status);
            refresh();
          } catch (e: any) {
            appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
          }
        },
      },
    ]);
  };

  const roleTone = (r: string) =>
    r === 'chairperson' ? 'violet' : r === 'treasurer' ? 'green' : r === 'secretary' ? 'sky' : 'neutral';

  return (
    <DeskScreen
      title={t('memberDirectory')}
      subtitle={`${list.length} ${t('membersLower')}`}
      refreshing={membersQuery.isRefetching}
      onRefresh={refresh}
    >
      {/* Officials strip */}
      {officials.length > 0 && (
        <Card style={{ gap: 8 }}>
          <Text style={styles.officialsTitle}>{t('officialsRegistry')}</Text>
          {officials.map((o) => (
            <View key={o.id} style={styles.officialRow}>
              <Ionicons name="ribbon-outline" size={15} color="#7c3aed" />
              <Text style={styles.officialName} numberOfLines={1}>{o.name}</Text>
              <Pill label={o.memberRole} tone={roleTone(o.memberRole) as any} />
            </View>
          ))}
        </Card>
      )}

      {/* Filters */}
      <View style={styles.chipWrap}>
        {([
          ['all', t('all')],
          ['officials', t('officials')],
          ['members', t('membersLower')],
        ] as const).map(([key, label]) => (
          <Pressable key={key} style={[styles.chip, filter === key && styles.chipActive]} onPress={() => setFilter(key)}>
            <Text style={[styles.chipText, filter === key && styles.chipTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {membersQuery.isLoading && <EmptyNote text={t('loading')} />}
      {!membersQuery.isLoading && filtered.length === 0 && <EmptyNote text={t('noMembers')} />}

      {filtered.map((m) => {
        const expanded = expandedId === m.id;
        const inactive = m.memberStatus !== 'active';
        return (
          <Card key={m.id} style={{ gap: 6, opacity: inactive ? 0.6 : 1 }}>
            <Pressable onPress={() => setExpandedId(expanded ? null : m.id)}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={1}>{m.name}</Text>
                  <Text style={styles.itemMeta} numberOfLines={1}>
                    {m.phone}{m.joined_at ? ` · ${fmtJoined(m.joined_at)}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Pill label={m.memberRole} tone={roleTone(m.memberRole) as any} />
                  {inactive && <Pill label={m.memberStatus} tone="red" />}
                </View>
              </View>
            </Pressable>

            {expanded && (
              <View style={styles.expanded}>
                {!!m.contributed_total && (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>{t('totalContributedLabel')}</Text>
                    <Text style={styles.kvValue}>{money(m.contributed_total ?? m.total_contributed)}</Text>
                  </View>
                )}
                {!!m.outstanding && Number(m.outstanding) > 0 && (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>{t('outstanding')}</Text>
                    <Text style={[styles.kvValue, { color: colors.red }]}>{money(m.outstanding)}</Text>
                  </View>
                )}
                <Pressable style={styles.detailLink} onPress={() => router.push({ pathname: '/chama/members/[id]', params: { id: m.id } } as any)}>
                  <Text style={styles.detailLinkText}>{t('viewMemberProfile')}</Text>
                  <Ionicons name="chevron-forward" size={13} color={colors.muted} />
                </Pressable>
                {isChair && m.memberRole !== 'chairperson' && (
                  <View style={styles.actionWrap}>
                    <Text style={styles.actionLabel}>{t('setRole')}</Text>
                    <View style={styles.chipWrap}>
                      {ASSIGNABLE_ROLES.filter((r) => r !== m.memberRole).map((r) => (
                        <Pressable key={r} style={styles.chip} onPress={() => changeRole(m, r)}>
                          <Text style={styles.chipText}>{r}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}
                {isChair && m.memberStatus === 'active' && (
                  <View style={styles.actionWrap}>
                    <View style={styles.chipWrap}>
                      <Pressable style={[styles.chip, styles.chipDanger]} onPress={() => setStatus(m, 'suspended')}>
                        <Text style={[styles.chipText, { color: colors.orange }]}>{t('suspend')}</Text>
                      </Pressable>
                      <Pressable style={[styles.chip, styles.chipDanger]} onPress={() => setStatus(m, 'removed')}>
                        <Text style={[styles.chipText, { color: colors.red }]}>{t('remove')}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
                {isChair && m.memberStatus !== 'active' && m.memberStatus !== 'removed' && (
                  <Pressable style={styles.detailLink} onPress={() => setStatus(m, 'active')}>
                    <Ionicons name="refresh-outline" size={13} color={colors.green} />
                    <Text style={[styles.detailLinkText, { color: colors.green }]}>{t('reactivate')}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </Card>
        );
      })}

      {/* Exit requests shortcut */}
      <Pressable style={styles.exitLink} onPress={() => router.push('/leadership/approvals' as any)}>
        <Ionicons name="exit-outline" size={16} color={colors.muted} />
        <Text style={styles.exitLinkText}>{t('exitRequestsHint')}</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} />
      </Pressable>
    </DeskScreen>
  );
}

function fmtJoined(d: string) {
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-KE', { month: 'short', year: 'numeric' });
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  officialsTitle: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  officialRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  officialName: { flex: 1, fontSize: 13, fontWeight: '800', color: c.ink },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 100, paddingVertical: 7, paddingHorizontal: 12,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  chipActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  chipDanger: { borderColor: `${colors.red}40` },
  chipText: { fontSize: 11, fontWeight: '800', color: c.muted },
  chipTextActive: { color: '#fff' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemName: { fontSize: 14, fontWeight: '800', color: c.ink, flex: 1 },
  itemMeta: { fontSize: 11, fontWeight: '600', color: c.muted, marginTop: 2 },
  expanded: { gap: 8, borderTopWidth: 1, borderTopColor: `${c.line}66`, paddingTop: 10 },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kvLabel: { color: c.muted, fontSize: 12, fontWeight: '700' },
  kvValue: { color: c.ink, fontSize: 13, fontWeight: '900' },
  detailLink: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  detailLinkText: { fontSize: 12, fontWeight: '800', color: '#7c3aed' },
  actionWrap: { gap: 6 },
  actionLabel: { fontSize: 10, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  exitLink: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  exitLinkText: { flex: 1, fontSize: 12, fontWeight: '800', color: c.muted },
}));
