import React, { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { useMobileNav } from '../../src/navigation/useMobileNav';
import WorkspaceSwitcherSheet from '../../src/components/WorkspaceSwitcherSheet';
import { Screen, themedSheet } from '../../src/components/ui';
import { IconChip, ListGroup, ListRow, SectionHeader, RADIUS } from '../../src/components/kit';
import { useI18n } from '../../src/i18n/LanguageContext';
import { useAppSettings } from '../../src/settings/appSettings';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

const ROLE_I18N: Record<string, I18nKey> = {
  chairperson: 'roleChairperson',
  treasurer: 'roleTreasurer',
  secretary: 'roleSecretary',
  auditor: 'roleAuditor',
  committee_member: 'roleCommittee',
  organizer: 'roleOrganizer',
  co_organizer: 'roleCoOrganizer',
  member: 'roleMember',
  owner: 'roleOwner',
  manager: 'roleManager',
  cashier: 'roleCashier',
  inventory: 'roleInventory',
  accountant: 'roleAccountant',
  staff: 'roleStaff',
};

export default function MeScreen() {
  const { user, workspace } = useAuth();
  const { activeWorkspace, role, isOfficial } = useWorkspace();
  const { isOfficial: navOfficial } = useMobileNav();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const appSettings = useAppSettings();
  const { t } = useI18n();

  const official = isOfficial || navOfficial;


  // Platform admins get quick access to the support inbox + web console.
  const adminQuery = useQuery({
    queryKey: ['admin-me'],
    queryFn: async () => unwrap<any>(await api.get('/admin/me')),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const isPlatformAdmin = Boolean(adminQuery.data);

  const openSwitcher = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setSwitcherOpen(true);
  };

  const go = async (route: string) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    router.push(route as any);
  };

  const roleLabel = role ? t(ROLE_I18N[role] || 'roleMember') : t('roleMember');
  const wsName = workspace?.name || activeWorkspace?.name || t('chamaFallback');
  const wsType = String(workspace?.type || activeWorkspace?.type || 'chama').replace('-', ' ');

  return (
    <>
      <Screen padBottom={false}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Profile banner — dark green hero with settings gear */}
          <Pressable
            style={styles.profileBanner}
            onPress={() => go('/profile')}
            accessibilityRole="button"
            accessibilityLabel={t('meProfileTitle')}
          >
            <Pressable
              onPress={() => { void go('/settings'); }}
              style={styles.gearBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('settingsTitle')}
            >
              <View style={styles.gearGlass}>
                <Ionicons name="settings" size={20} color="#fff" />
              </View>
            </Pressable>
            {user?.avatar_url ? (
              <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
            ) : (
              <Text style={styles.avatar}>{(user?.name || user?.phone || 'M').slice(0, 1).toUpperCase()}</Text>
            )}
            <Text style={styles.name}>{user?.name || t('meMemberFallback')}</Text>
            <Text style={styles.detail}>{user?.phone || user?.email || t('meContactMissing')}</Text>
            <View style={styles.membershipPill}>
              <Text style={styles.membershipText}>
                {t('meMembershipNo', { id: workspace?.membershipId ? String(workspace.membershipId).slice(-6).toUpperCase() : '—' })}
              </Text>
            </View>
          </Pressable>

          {/* Security status — one glanceable row into Settings */}
          <ListGroup>
            <ListRow
              icon="lock-closed"
              tone="green"
              title={t('meSectionSecurity')}
              subtitle={appSettings.appLock ? t('meSecLockOn') : t('meSecLockOff')}
              onPress={() => go('/settings')}
            />
          </ListGroup>

          {/* My chamas */}
          <SectionHeader title={t('meMyChamas')} />
          {/* Current membership with Switch */}
          <Pressable onPress={openSwitcher} accessibilityRole="button">
            <View style={styles.workspaceCard}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.workspaceName} numberOfLines={1}>{wsName}</Text>
                <Text style={styles.detail} numberOfLines={1}>{wsType} · {roleLabel}</Text>
              </View>
              <View style={styles.switchPill}>
                <Text style={styles.switchText}>{t('meSwitch')}</Text>
                <Ionicons name="swap-vertical" size={14} color="#0F6B26" />
              </View>
            </View>
          </Pressable>
          <View style={{ height: 10 }} />
          <ListGroup>
            <ListRow
              icon="compass"
              tone="teal"
              title={t('meBrowseTitle')}
              subtitle={t('meBrowseSub')}
              onPress={() => go('/browse-chamas')}
            />
            <ListRow
              icon="cash"
              tone="amber"
              title={t('meCreateGroupTitle')}
              subtitle={t('meCreateGroupSub')}
              onPress={() => go('/create-group')}
            />
            <ListRow
              icon="mail-open"
              tone="teal"
              title={t('meInvitesTitle')}
              subtitle={t('meInvitesSub')}
              onPress={() => go('/group-invitations')}
            />
            {official ? (
              <ListRow
                icon="settings"
                tone="green"
                title={t('wsSettingsTitle')}
                subtitle={t('wsSettingsSub')}
                onPress={() => go('/chama/workspace-settings')}
              />
            ) : null}
          </ListGroup>

          {/* More */}
          <SectionHeader title={t('meMore')} />
          <ListGroup>
            <ListRow
              icon="wallet"
              tone="green"
              title={t('mePersonalSpace')}
              subtitle={t('mePersonalSpaceSub')}
              onPress={() => go('/personal')}
            />
            <ListRow
              icon="help-buoy"
              tone="teal"
              title={t('meSupportCenter')}
              subtitle={t('meSupportCenterSub')}
              onPress={() => go('/support')}
            />
          </ListGroup>

          {/* Plan and billing (officials) */}
          {official && (
            <>
              <SectionHeader title={t('meSectionSubscription')} />
              <ListGroup>
                <ListRow
                  icon="card"
                  tone="teal"
                  title={t('meBillingTitle')}
                  subtitle={t('meBillingDesc')}
                  onPress={() => go('/billing')}
                />
              </ListGroup>
            </>
          )}

          {/* Platform admin quick access */}
          {isPlatformAdmin && (
            <>
              <SectionHeader title={t('meSectionAdmin')} />
              <ListGroup>
                <ListRow
                  icon="mail-unread"
                  tone="amber"
                  title={t('admInboxTitle')}
                  subtitle={t('admInboxSub')}
                  onPress={() => go('/admin-inbox')}
                />
                <ListRow
                  icon="desktop"
                  tone="teal"
                  title={t('admConsoleTitle')}
                  subtitle={t('admConsoleSub')}
                  onPress={() => void Linking.openURL('https://app.chamamanager.co.ke/admin')}
                />
              </ListGroup>
            </>
          )}

          {/* Membership exit — guided, not destructive */}
          <SectionHeader title={t('meSectionMembershipExit')} />
          <View style={styles.exitCard}>
            <IconChip icon="exit-outline" tone="amber" size={20} />
            <View style={{ flex: 1 }}>
              <Text style={styles.exitTitle}>{t('meExitTitle')}</Text>
              <Text style={styles.exitSub}>{t('meExitSub')}</Text>
            </View>
          </View>
        </ScrollView>
      </Screen>

      <WorkspaceSwitcherSheet visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 4, paddingBottom: 26 },
  profileBanner: {
    backgroundColor: '#0A3F22', borderRadius: 26, paddingVertical: 24, paddingHorizontal: 18,
    alignItems: 'center', overflow: 'hidden', marginBottom: 12,
  },
  gearBtn: { position: 'absolute', right: 12, top: 12, zIndex: 2 },
  gearGlass: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatar: {
    color: '#ffffff', backgroundColor: '#16A34A', width: 72, height: 72,
    borderRadius: 36, borderWidth: 3, borderColor: '#ffffff',
    textAlign: 'center', textAlignVertical: 'center',
    overflow: 'hidden', fontSize: 28, fontWeight: '800',
  },
  avatarImg: { width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: '#ffffff' },
  name: { color: '#ffffff', fontSize: 20, fontWeight: '800', marginTop: 10, letterSpacing: -0.3 },
  detail: { color: '#B7DCC0', fontSize: 14, lineHeight: 20, marginTop: 2 },
  membershipPill: {
    backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 12,
    paddingVertical: 6, paddingHorizontal: 12, marginTop: 10,
  },
  membershipText: { color: '#ffffff', fontSize: 12, fontWeight: '600', letterSpacing: 0.4 },
  workspaceCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: c.white, borderRadius: RADIUS.lg,
    paddingVertical: 12, paddingHorizontal: 14, minHeight: 64,
    shadowColor: '#0A3F22', shadowOpacity: 0.07, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  workspaceName: { color: '#0A3F22', fontSize: 16, fontWeight: '800' },
  switchPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#DDF1E1', borderRadius: 14, paddingVertical: 8, paddingHorizontal: 14,
    minHeight: 44,
  },
  switchText: { color: '#0F6B26', fontSize: 14, fontWeight: '700' },
  exitCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: RADIUS.lg,
    padding: 14,
    shadowColor: '#0A3F22', shadowOpacity: 0.07, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  exitTitle: { color: '#0A3F22', fontSize: 15, fontWeight: '700' },
  exitSub: { color: '#4F6455', fontSize: 13, marginTop: 3, lineHeight: 18 },
}));
