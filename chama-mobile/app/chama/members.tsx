import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../src/auth/AuthContext';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { canManageMembers } from '../../src/permissions/permissions';
import { OFFICIAL_ROLES } from '../../src/navigation/mobileNavRegistry';
import api, { unwrap } from '../../src/api/client';
import ScreenHeader from '../../src/components/ScreenHeader';
import ListItem from '../../src/components/ListItem';
import SectionHeader from '../../src/components/SectionHeader';
import { SkeletonListItem } from '../../src/components/LoadingSkeleton';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function MembersScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const { type: workspaceType, role } = useWorkspace();
  const { filter } = useLocalSearchParams<{ filter?: string }>();
  const workspaceId = workspace?._id || workspace?.id;
  const [search, setSearch] = useState('');
  const officialsOnly = filter === 'officials';
  const canManage = canManageMembers(role, workspaceType);

  const membersQuery = useQuery({
    queryKey: ['members', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const base = workspaceType === 'contribution-group' ? '/contribution-groups' : '/chamas';
      const res = unwrap<any>(await api.get(`${base}/${workspaceId}/members`));
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.members)) return res.members;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 30_000,
  });

  const officialRoleSet = new Set(OFFICIAL_ROLES.map((r) => r.toLowerCase().replace(/ /g, '_')));
  const isOfficialRole = (role?: string) => officialRoleSet.has((role || '').toLowerCase().replace(/ /g, '_'));

  const filteredMembers = (membersQuery.data || []).filter((member: any) => {
    if (officialsOnly && !isOfficialRole(member.role)) return false;
    const q = search.toLowerCase();
    const name = member.user_id?.name || member.name || '';
    const phone = member.user_id?.phone || member.phone || '';
    return name.toLowerCase().includes(q) || phone.includes(q);
  });

  const activeMembers = filteredMembers.filter((m: any) => m.status === 'active');
  const inactiveMembers = filteredMembers.filter((m: any) => m.status !== 'active');

  const handleMemberPress = async (member: any) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    router.push(`/chama/members/${member._id || member.id}`);
  };

  const handleAddMember = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    // Contribution groups manage members (add/invite/roles) on the
    // group-manage screen; the chama add-member route doesn't exist yet.
    router.push(
      (workspaceType === 'contribution-group' ? '/group-manage' : '/chama/members/add') as any
    );
  };

  return (
    <Screen>
      <ScreenHeader title={officialsOnly ? t('officials') : t('members')} />

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search-outline" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('searchMembers')}
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
          clearButtonMode="while-editing"
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={membersQuery.isRefetching}
            onRefresh={() => { membersQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {/* Active Members */}
        <SectionHeader label={t('activeMembersCount', { count: activeMembers.length })} />
        <Card style={styles.list}>
          {membersQuery.isLoading ? (
            <>
              <SkeletonListItem />
              <SkeletonListItem />
              <SkeletonListItem />
            </>
          ) : activeMembers.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title={t('noActiveMembers')}
              description={t('noActiveDesc')}
            />
          ) : (
            activeMembers.map((member: any) => (
              <ListItem
                key={member._id || member.id}
                title={member.user_id?.name || member.name || t('unknown')}
                subtitle={member.role || t('roleMember')}
                icon="person-outline"
                iconColor={colors.green}
                onPress={() => handleMemberPress(member)}
              />
            ))
          )}
        </Card>

        {/* Inactive Members */}
        {inactiveMembers.length > 0 && (
          <>
            <SectionHeader label={t('inactiveMembersCount', { count: inactiveMembers.length })} />
            <Card style={styles.list}>
              {inactiveMembers.map((member: any) => (
                <ListItem
                  key={member._id || member.id}
                  title={member.user_id?.name || member.name || t('unknown')}
                  subtitle={`${member.role || t('roleMember')} · ${member.status}`}
                  icon="person-outline"
                  iconColor={colors.muted}
                  onPress={() => handleMemberPress(member)}
                />
              ))}
            </Card>
          </>
        )}

        {membersQuery.isError && (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorTitle}>{t('membersLoadError')}</Text>
              <Text style={styles.errorHint}>{t('tapToRetry')}</Text>
            </View>
          </Card>
        )}
      </ScrollView>

      {/* Add Member FAB (managers only — organizers/co-organizers for groups) */}
      {canManage && (
        <Pressable
          style={styles.fab}
          onPress={handleAddMember}
          accessibilityRole="button"
          accessibilityLabel={t('addMember')}
        >
          <Ionicons name="add" size={24} color={colors.white} />
        </Pressable>
      )}
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 24,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: c.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E8F0EA',
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  searchInput: {
    flex: 1,
    color: c.ink,
    fontSize: 15,
    paddingVertical: 10,
  },
  list: {
    overflow: 'hidden',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  errorTitle: {
    color: c.red,
    fontSize: 14,
    fontWeight: '700',
  },
  errorHint: {
    color: '#4F6455',
    fontSize: 13,
    marginTop: 2,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.green,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: c.green,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
}));
