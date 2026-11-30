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
import HelpCenterSheet from '../../src/components/HelpCenterSheet';
import ContactSupportSheet from '../../src/components/ContactSupportSheet';
import ContinueOnWebCard from '../../src/components/ContinueOnWebCard';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/LanguageContext';
import { useTheme } from '../../src/theme/useTheme';
import { I18nKey, Language } from '../../src/constants/i18n';
import { appConfirm } from '../../src/components/DialogHost';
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

function MenuRow({ icon, title, subtitle, onPress, danger }: {
  icon: string; title: string; subtitle?: string; onPress: () => void; danger?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={[styles.menuIcon, danger && styles.menuIconDanger]}>
        <Ionicons name={icon as any} size={18} color={danger ? colors.red : colors.green} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuTitle, danger && { color: colors.red }]}>{title}</Text>
        {subtitle ? <Text style={styles.menuSub}>{subtitle}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

export default function MeScreen() {
  const { user, workspace, logout } = useAuth();
  const { activeWorkspace, role, isOfficial, type } = useWorkspace();
  const isChamaBacked = ['chama', 'burial-chama'].includes(type);
  const { isOfficial: navOfficial } = useMobileNav();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const { language, setLanguage, t } = useI18n();
  const { themeMode, setThemeMode } = useTheme();

  const official = isOfficial || navOfficial;
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const webBase = `https://app.chamamanager.co.ke/workspace/${workspaceId}`;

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

  const signOut = async () => {
    const ok = await appConfirm(t('signOutTitle'), t('signOutMsg'), {
      confirmText: t('signOutYes'),
      cancelText: t('cancel'),
      danger: true,
    });
    if (!ok) return;
    try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); } catch {}
    await logout();
    router.replace('/(auth)/login');
  };

  return (
    <>
      <Screen padBottom={false}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* My Account */}
          <Card style={styles.profile}>
            {user?.avatar_url ? (
              <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
            ) : (
              <Text style={styles.avatar}>{(user?.name || user?.phone || 'M').slice(0, 1).toUpperCase()}</Text>
            )}
            <Text style={styles.name}>{user?.name || t('meMemberFallback')}</Text>
            <Text style={styles.detail}>{user?.phone || user?.email || t('meContactMissing')}</Text>
            <Text style={styles.membershipNo}>{t('meMembershipNo', { id: workspace?.membershipId ? String(workspace.membershipId).slice(-6).toUpperCase() : '—' })}</Text>
          </Card>

          {/* Language */}
          <Text style={styles.section}>{t('language').toUpperCase()}</Text>
          <Card style={styles.langCard}>
            {(['en', 'sw'] as Language[]).map((lang) => {
              const active = language === lang;
              return (
                <Pressable
                  key={lang}
                  style={[styles.langChip, active && styles.langChipActive]}
                  onPress={() => {
                    if (language === lang) return;
                    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                    void appConfirm(t('setConfirmTitle'), t('setConfirmMsg')).then((ok) => { if (ok) setLanguage(lang); });
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.langChipText, active && styles.langChipTextActive]}>
                    {lang === 'en' ? 'English' : 'Kiswahili'}
                  </Text>
                </Pressable>
              );
            })}
          </Card>

          {/* Theme */}
          <Text style={styles.section}>{t('theme').toUpperCase()}</Text>
          <Card style={styles.langCard}>
            {(['light', 'dark', 'system'] as const).map((mode) => {
              const active = themeMode === mode;
              const iconName =
                mode === 'light'
                  ? 'sunny-outline'
                  : mode === 'dark'
                  ? 'moon-outline'
                  : 'phone-portrait-outline';
              const label =
                mode === 'light'
                  ? t('themeLight')
                  : mode === 'dark'
                  ? t('themeDark')
                  : t('themeSystem');
              return (
                <Pressable
                  key={mode}
                  style={[styles.langChip, active && styles.langChipActive]}
                  onPress={() => {
                    if (themeMode === mode) return;
                    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                    void appConfirm(t('setConfirmTitle'), t('setConfirmMsg')).then((ok) => { if (ok) setThemeMode(mode); });
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <View style={styles.chipContent}>
                    <Ionicons
                      name={iconName}
                      size={15}
                      color={active ? colors.green : colors.muted}
                    />
                    <Text style={[styles.langChipText, active && styles.langChipTextActive]}>
                      {label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </Card>

          {/* My Membership */}
          <Text style={styles.section}>{t('meSectionMembership').toUpperCase()}</Text>
          <Pressable onPress={openSwitcher}>
            <Card style={styles.workspaceCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.workspaceName}>{workspace?.name || activeWorkspace?.name || t('chamaFallback')}</Text>
                <Text style={styles.detail}>
                  {String(workspace?.type || activeWorkspace?.type || 'chama').replace('-', ' ')} · {role ? t(ROLE_I18N[role] || 'roleMember') : t('roleMember')}
                </Text>
              </View>
              <View style={styles.switchPill}>
                <Text style={styles.switchText}>{t('meSwitch')}</Text>
                <Ionicons name="swap-vertical" size={14} color={colors.green} />
              </View>
            </Card>
          </Pressable>

          <View style={styles.listCard}>
            <MenuRow
              icon="wallet-outline"
              title={t('mePersonalSpace')}
              subtitle={t('mePersonalSpaceSub')}
              onPress={() => go('/personal')}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="compass-outline"
              title={t('meBrowseTitle')}
              subtitle={t('meBrowseSub')}
              onPress={() => go('/browse-chamas')}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="help-buoy-outline"
              title={t('meSupportCenter')}
              subtitle={t('meSupportCenterSub')}
              onPress={() => go('/support')}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="cash-outline"
              title={t('meCreateGroupTitle')}
              subtitle={t('meCreateGroupSub')}
              onPress={() => go('/create-group')}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="settings-outline"
              title={t('meAppSettingsTitle')}
              subtitle={t('meAppSettingsSub')}
              onPress={() => go('/settings')}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="id-card-outline"
              title={t('meKycTitle')}
              subtitle={t('meKycSub')}
              onPress={() => go('/kyc')}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="ribbon-outline"
              title={t('meProfileTitle')}
              subtitle={t('meProfileSub')}
              onPress={() => go('/profile')}
            />
          </View>
          <ContinueOnWebCard
            title={t('meKycWebTitle')}
            description={t('meKycWebDesc')}
            url={`${webBase}/profile`}
          />

          {/* Security */}
          <Text style={styles.section}>{t('meSectionSecurity').toUpperCase()}</Text>
          <View style={styles.listCard}>
            <MenuRow
              icon="lock-closed-outline"
              title={t('mePasswordTitle')}
              subtitle={t('mePasswordSub')}
              onPress={() => {}}
            />
            {isChamaBacked && (
              <>
                <View style={styles.divider} />
                <MenuRow
                  icon="keypad-outline"
                  title={t('mePinTitle')}
                  subtitle={t('mePinSub')}
                  onPress={() => official ? go('/leadership') : go('/leadership')}
                />
              </>
            )}
            <View style={styles.divider} />
            <MenuRow
              icon="phone-portrait-outline"
              title={t('meDevicesTitle')}
              subtitle={t('meDevicesSub')}
              onPress={() => {}}
            />
          </View>

          {/* My Records */}
          <Text style={styles.section}>{t('meSectionRecords').toUpperCase()}</Text>
          <View style={styles.listCard}>
            {isChamaBacked && (
              <>
                <MenuRow
                  icon="document-text-outline"
                  title={t('meStatementsTitle')}
                  subtitle={t('meStatementsSub')}
                  onPress={() => go('/statements')}
                />
                <View style={styles.divider} />
              </>
            )}
            <MenuRow
              icon="cash-outline"
              title={t('meContributionsTitle')}
              subtitle={t('meContributionsSub')}
              onPress={() => go('/contributions')}
            />
            {isChamaBacked && (
              <>
                <View style={styles.divider} />
                <MenuRow
                  icon="shield-checkmark-outline"
                  title={t('meTrustTitle')}
                  subtitle={t('meTrustSub')}
                  onPress={() => go('/chama/trust-score')}
                />
              </>
            )}
          </View>

          {/* Chama Subscription (officials) */}
          {official && (
            <>
              <Text style={styles.section}>{t('meSectionSubscription').toUpperCase()}</Text>
              <ContinueOnWebCard
                title={t('meBillingTitle')}
                description={t('meBillingDesc')}
                url={`${webBase}/billing`}
              />
            </>
          )}

          {/* Support */}
          <Text style={styles.section}>{t('meSectionSupport').toUpperCase()}</Text>
          <View style={styles.listCard}>
            <MenuRow
              icon="help-buoy-outline"
              title={t('meHelpTitle')}
              subtitle={t('meHelpSub')}
              onPress={() => {
                try { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                setHelpOpen(true);
              }}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="chatbubble-ellipses-outline"
              title={t('meSupportTitle')}
              subtitle={t('meSupportSub')}
              onPress={() => {
                try { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                setContactOpen(true);
              }}
            />
          </View>

          {/* Join another chama */}
          <View style={styles.listCard}>
            <MenuRow
              icon="mail-open-outline"
              title={t('meInvitesTitle')}
              subtitle={t('meInvitesSub')}
              onPress={() => go('/group-invitations')}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="ticket-outline"
              title={t('meJoinTitle')}
              subtitle={t('meJoinSub')}
              onPress={() => go('/join')}
            />
          </View>

          {/* Platform admin quick access */}
          {isPlatformAdmin && (
            <>
              <Text style={styles.section}>{t('meSectionAdmin').toUpperCase()}</Text>
              <View style={styles.listCard}>
                <MenuRow
                  icon="mail-unread-outline"
                  title={t('admInboxTitle')}
                  subtitle={t('admInboxSub')}
                  onPress={() => go('/admin-inbox')}
                />
                <View style={styles.divider} />
                <MenuRow
                  icon="desktop-outline"
                  title={t('admConsoleTitle')}
                  subtitle={t('admConsoleSub')}
                  onPress={() => void Linking.openURL('https://app.chamamanager.co.ke/admin')}
                />
              </View>
            </>
          )}

          {/* Membership exit — guided, not destructive */}
          <Text style={styles.section}>{t('meSectionMembershipExit').toUpperCase()}</Text>
          <Card style={styles.exitCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.exitTitle}>{t('meExitTitle')}</Text>
              <Text style={styles.exitSub}>{t('meExitSub')}</Text>
            </View>
            <Pressable onPress={() => {}} style={styles.exitBtn}>
              <Text style={styles.exitBtnText}>{t('meExitBtn')}</Text>
            </Pressable>
          </Card>

          <Pressable onPress={signOut} style={styles.signOut}>
            <Text style={styles.signOutText}>{t('meSignOut')}</Text>
          </Pressable>
        </ScrollView>
      </Screen>

      <WorkspaceSwitcherSheet visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
      <HelpCenterSheet
        visible={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenContact={() => setContactOpen(true)}
      />
      <ContactSupportSheet
        visible={contactOpen}
        onClose={() => setContactOpen(false)}
      />
    </>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 26 },
  profile: { alignItems: 'center', paddingVertical: 24 },
  avatar: {
    color: c.green, backgroundColor: c.mint, width: 60, height: 60,
    borderRadius: 22, textAlign: 'center', textAlignVertical: 'center',
    overflow: 'hidden', fontSize: 24, fontWeight: '900',
  },
  avatarImg: { width: 60, height: 60, borderRadius: 22 },
  name: { color: c.ink, fontSize: 21, fontWeight: '900', marginTop: 7 },
  detail: { color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 4 },
  membershipNo: { color: c.muted, fontSize: 12, fontWeight: '700', marginTop: 6, letterSpacing: 0.5 },
  section: { color: c.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1, marginTop: 7 },
  langCard: { flexDirection: 'row', gap: 8, padding: 8 },
  langChip: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11,
    borderRadius: 12, borderWidth: 1, borderColor: c.line,
    backgroundColor: c.white,
  },
  chipContent: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  langChipActive: { borderColor: c.green, backgroundColor: c.mint },
  langChipText: { color: c.ink, fontSize: 14, fontWeight: '800' },
  langChipTextActive: { color: c.green },
  workspaceCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  workspaceName: { color: c.ink, fontSize: 16, fontWeight: '800' },
  switchPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: c.mint, borderRadius: 100, paddingVertical: 6, paddingHorizontal: 12,
  },
  switchText: { color: c.green, fontSize: 13, fontWeight: '800' },
  listCard: {
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line, overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 13, paddingHorizontal: 16, minHeight: 56,
  },
  rowPressed: { backgroundColor: c.paper },
  menuIcon: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center',
  },
  menuIconDanger: { backgroundColor: `${c.red}12` },
  menuTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  menuSub: { color: c.muted, fontSize: 12, marginTop: 1 },
  divider: { height: 1, backgroundColor: c.line, marginLeft: 64 },
  exitCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderColor: `${c.orange}50`, backgroundColor: `${c.orange}08`,
  },
  exitTitle: { color: c.ink, fontSize: 15, fontWeight: '900' },
  exitSub: { color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 3 },
  exitBtn: {
    backgroundColor: c.orange, borderRadius: 12,
    paddingVertical: 10, paddingHorizontal: 14,
  },
  exitBtnText: { color: c.white, fontSize: 13, fontWeight: '800' },
  signOut: {
    alignItems: 'center', paddingVertical: 14, marginTop: 4,
  },
  signOutText: { color: c.red, fontSize: 15, fontWeight: '800' },
}));
