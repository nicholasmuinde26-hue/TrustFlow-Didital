import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated, Dimensions, Modal, Pressable, ScrollView,
  StyleSheet, Text, TouchableWithoutFeedback, View,
} from 'react-native';
import * as Haptics from '@/src/settings/haptics';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../auth/AuthContext';
import { useAppColors, useThemedStyles } from './ui';
import { lightTokens, ThemeTokens } from '../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/LanguageContext';
import { useWorkspaceActivity } from '../features/notifications/useWorkspaceActivity';
import { router } from 'expo-router';
import { appConfirm, toastApi } from './DialogHost';
import type { I18nKey } from '../constants/i18n';

type Props = { visible: boolean; onClose: () => void };

const WORKSPACE_TYPE_KEYS: Record<string, I18nKey> = {
  chama: 'compTypeChama',
  'burial-chama': 'compTypeBurial',
  business: 'compTypeBusiness',
  'contribution-group': 'compTypeGroup',
};

function getRoleColor(role: string | undefined, fallback: string): string {
  const r = (role ?? '').toLowerCase();
  if (r === 'chairperson') return '#7c3aed';
  if (r === 'treasurer')   return '#b45309';
  if (r === 'secretary')   return '#0369a1';
  return fallback;
}

// Text/icon color that stays readable on the themed `green` (mint in dark).
function onGreen(c: ThemeTokens): string {
  return c.green === lightTokens.green ? '#ffffff' : '#0d1917';
}

export default function WorkspaceSwitcherSheet({ visible, onClose }: Props) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { workspace, workspaces, selectWorkspace } = useAuth();
  const queryClient = useQueryClient();
  // Unread activity per chama (notices + chat + announcements) — shown as
  // count badges so members can see which group needs attention before
  // switching. Shares the cache with the app-wide inbox badge.
  const { byWorkspace } = useWorkspaceActivity();
  const activityById = new Map(byWorkspace.map((a) => [a.workspaceId, a.total]));
  const [slideAnim] = useState(() => new Animated.Value(0));
  const { height } = Dimensions.get('window');

  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, { toValue: 1, useNativeDriver: true, damping: 20, stiffness: 200 }).start();
    } else {
      Animated.timing(slideAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start();
    }
  }, [visible, slideAnim]);

  const handleSelect = useCallback(async (item: typeof workspace) => {
    if (!item) return;
    const currentId = String(workspace?._id || workspace?.id);
    const nextId    = String(item._id || item.id);
    if (currentId === nextId) { onClose(); return; }

    // Confirm before switching — balances and records are workspace-scoped,
    // so an accidental tap shouldn't dump the member into the wrong group.
    const ok = await appConfirm(
      t('wsSwitchTitle'),
      t('wsSwitchMsg', { name: item.name || t('compWorkspaceFallback') }),
    );
    if (!ok) return;

    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}

    await selectWorkspace(item);
    // Invalidate all workspace-keyed queries so tabs rebuild cleanly
    queryClient.invalidateQueries({ predicate: q => q.queryKey.includes(currentId) });
    queryClient.invalidateQueries({ predicate: q => q.queryKey.includes(nextId) });
    toastApi.success(t('wsSwitched', { name: item.name || t('compWorkspaceFallback') }));
    onClose();
  }, [workspace, selectWorkspace, queryClient, onClose, t]);

  const translateY = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [height, 0],
  });

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay} />
      </TouchableWithoutFeedback>

      <Animated.View style={[styles.sheet, { transform: [{ translateY }], paddingBottom: 36 + insets.bottom }]}>
        {/* Handle */}
        <View style={styles.handle} />

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{t('compWorkspaces')}</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {/* Personal Space is user-scoped, not a workspace — pinned on top so
              it's reachable from any group and works with zero groups. */}
          <Pressable
            onPress={() => { onClose(); router.push('/personal' as any); }}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            accessibilityRole="button"
          >
            <View style={[styles.avatar, { backgroundColor: `${colors.green}18` }]}>
              <Ionicons name="wallet-outline" size={20} color={colors.green} />
            </View>
            <View style={styles.info}>
              <Text style={styles.name}>{t('mePersonalSpace')}</Text>
              <Text style={styles.meta}>{t('mePersonalSpaceSub')}</Text>
            </View>
          </Pressable>

          {workspaces.map(item => {
            const id     = String(item._id || item.id);
            const active = id === String(workspace?._id || workspace?.id);
            const typeKey = WORKSPACE_TYPE_KEYS[item.type ?? ''];
            const typeLabel = typeKey ? t(typeKey) : (item.type ?? t('compWorkspaceFallback'));
            const roleColor = getRoleColor(item.role, colors.green);

            return (
              <Pressable
                key={id}
                onPress={() => handleSelect(item)}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                accessibilityRole="button"
                accessibilityLabel={t('compSwitchTo', { name: item.name ?? '' })}
              >
                {/* Avatar */}
                <View style={[styles.avatar, active && styles.avatarActive]}>
                  <Text style={[styles.avatarText, active && styles.avatarTextActive]}>
                    {(item.name || 'C').slice(0, 1).toUpperCase()}
                  </Text>
                </View>

                {/* Info */}
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>{item.name || t('compWorkspaceFallback')}</Text>
                  <Text style={styles.meta}>{typeLabel}</Text>
                </View>

                {/* Role badge */}
                <View style={[styles.roleBadge, { backgroundColor: `${roleColor}18` }]}>
                  <Text style={[styles.roleText, { color: roleColor }]}>
                    {item.role ? String(item.role).replace('-', ' ') : t('roleMember')}
                  </Text>
                </View>

                {/* Unread activity count for this chama */}
                {(activityById.get(id) ?? 0) > 0 && (
                  <View style={styles.unreadBadge} accessibilityLabel={t('unreadNotices', { count: activityById.get(id) ?? 0 })}>
                    <Text style={styles.unreadBadgeText}>
                      {(activityById.get(id) ?? 0) > 9 ? '9+' : activityById.get(id)}
                    </Text>
                  </View>
                )}

                {active && <Ionicons name="checkmark-circle" size={20} color={colors.green} style={{ marginLeft: 4 }} />}

              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          style={styles.newRow}
          onPress={() => {
            onClose();
            router.push('/(auth)/onboarding?add=1' as any);
          }}
          accessibilityRole="button"
        >
          <Ionicons name="add-circle-outline" size={20} color="#0f766e" />
          <Text style={styles.newRowText}>{t('wsRequestNew')}</Text>
        </Pressable>

        {workspaces.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{t('compNoWorkspaces')}</Text>
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.42)' },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: c.white, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingBottom: 36, maxHeight: '82%',
  },
  handle: {
    width: 40, height: 4, borderRadius: 2, backgroundColor: c.line,
    alignSelf: 'center', marginTop: 12, marginBottom: 4,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 22, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: c.line,
  },
  headerTitle: { color: c.ink, fontSize: 17, fontWeight: '800' },
  closeBtn: { padding: 4 },
  list: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, gap: 4 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 13, paddingHorizontal: 10, borderRadius: 16,
    minHeight: 64,
  },
  rowPressed: { backgroundColor: c.paper },
  avatar: {
    width: 44, height: 44, borderRadius: 15,
    backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center',
  },
  avatarActive: { backgroundColor: c.green },
  avatarText: { color: c.green, fontWeight: '900', fontSize: 17 },
  avatarTextActive: { color: onGreen(c) },
  info: { flex: 1 },
  name: { color: c.ink, fontSize: 15, fontWeight: '800' },
  meta: { color: c.muted, fontSize: 13, marginTop: 2 },
  roleBadge: { borderRadius: 20, paddingVertical: 4, paddingHorizontal: 10 },
  roleText: { fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  unreadBadge: {
    minWidth: 22, height: 22, borderRadius: 11,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 6, marginLeft: 2,
  },
  unreadBadgeText: { color: onGreen(c), fontSize: 11, fontWeight: '800' },
  empty: { alignItems: 'center', paddingVertical: 32 },
  emptyText: { color: c.muted, fontSize: 15 },
  newRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginHorizontal: 22, marginTop: 12, paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 14, borderWidth: 1, borderColor: c.line, borderStyle: 'dashed',
  },
  newRowText: { color: '#0f766e', fontSize: 15, fontWeight: '700' },
});
