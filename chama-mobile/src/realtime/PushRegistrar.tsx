import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { getNotifications, registerForPushNotificationsAsync } from './pushNotifications';

/**
 * Registers the device for Expo push once the user is signed in, and routes
 * notification taps to the inbox. Mounted once in the root layout.
 *
 * Push payloads carry `data.workspaceId` (the notification's owning
 * workspace). When a tap arrives for a different workspace the user belongs
 * to, we switch the active workspace first so the inbox, badges and screens
 * the user lands on belong to the notified workspace — never the previous
 * one.
 */
export default function PushRegistrar() {
  const { user, workspace, workspaces, selectWorkspace } = useAuth();
  const registeredFor = useRef<string | null>(null);
  // Latest values for the notification listener (registered once).
  const stateRef = useRef({ workspace, workspaces, selectWorkspace });
  useEffect(() => {
    stateRef.current = { workspace, workspaces, selectWorkspace };
  }, [workspace, workspaces, selectWorkspace]);

  // Foreground presentation: while the app is open, incoming pushes and
  // locally-scheduled notifications still pop as a banner, play sound and
  // badge — like a real app — instead of being silently swallowed.
  useEffect(() => {
    const Notifications = getNotifications();
    Notifications?.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  }, []);

  useEffect(() => {
    if (!user) {
      registeredFor.current = null;
      return;
    }
    const userId = String((user as any)?._id || (user as any)?.id || '');
    if (!userId || registeredFor.current === userId) return;
    registeredFor.current = userId;

    registerForPushNotificationsAsync().catch(() => {});
  }, [user]);

  // Tapping a push opens the inbox (chat tab hosts notifications + messages),
  // switching workspace first when the push belongs to another of the user's
  // workspaces.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const Notifications = getNotifications();
    if (!Notifications) return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = (response?.notification?.request?.content?.data || {}) as Record<string, any>;
      const actionId = String((response as any)?.actionIdentifier || '');

      // Action-button taps route straight to the task, not the inbox.
      if (actionId === 'pay-now') {
        try { router.push('/contribute' as any); } catch { /* navigator may not be ready */ }
        return;
      }
      if (actionId === 'review') {
        try { router.push('/leadership/approvals' as any); } catch { /* navigator may not be ready */ }
        return;
      }
      // 'later' and default taps fall through to the inbox.

      const targetWorkspaceId = data?.workspaceId ? String(data.workspaceId) : null;

      const { workspace: current, workspaces: list, selectWorkspace: select } = stateRef.current;
      const currentId = String(current?._id || current?.id || '');
      const target = targetWorkspaceId
        ? list.find((w: any) => String(w._id || w.id) === targetWorkspaceId)
        : null;

      const openInbox = () => {
        try {
          router.push('/(tabs)/chat' as any);
        } catch { /* navigator may not be ready */ }
      };

      // Only switch when the push names a workspace the user actually belongs
      // to and it differs from the active one. Otherwise just open the inbox.
      if (target && targetWorkspaceId !== currentId) {
        select(target).then(openInbox).catch(openInbox);
      } else {
        openInbox();
      }
    });
    return () => sub.remove();
  }, []);

  return null;
}
