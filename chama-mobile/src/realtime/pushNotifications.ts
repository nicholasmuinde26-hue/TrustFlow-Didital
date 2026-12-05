import { Platform } from 'react-native';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import api from '../api/client';

type NotificationsModule = typeof import('expo-notifications');

let cached: NotificationsModule | null | undefined;

/**
 * Every native module expo-notifications requireNativeModule()s while its
 * JS is being evaluated (including ExpoApplication via expo-application).
 * If ANY is missing, evaluating the package throws — and Metro reports that
 * as a fatal error even inside try/catch — so we probe first with
 * requireOptionalNativeModule, which never throws.
 */
const REQUIRED_NATIVE_MODULES = [
  'ExpoApplication',
  'ExpoBadgeModule',
  'ExpoBackgroundNotificationTasksModule',
  'ExpoNotificationCategoriesModule',
  'ExpoNotificationChannelGroupManager',
  'ExpoNotificationChannelManager',
  'ExpoNotificationPermissionsModule',
  'ExpoNotificationPresenter',
  'ExpoNotificationScheduler',
  'ExpoNotificationsEmitter',
  'ExpoNotificationsHandlerModule',
  'ExpoPushTokenManager',
  'NotificationsServerRegistrationModule',
];

/**
 * Lazily loads expo-notifications. Returns null when the binary doesn't ship
 * the native modules (e.g. Expo Go) so push simply no-ops instead of crashing.
 */
export function getNotifications(): NotificationsModule | null {
  if (cached !== undefined) return cached;
  const nativesPresent = REQUIRED_NATIVE_MODULES.every(
    (name) => requireOptionalNativeModule(name) != null
  );
  if (!nativesPresent) {
    cached = null;
    return cached;
  }
  let mod: NotificationsModule | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('expo-notifications');
  } catch {
    mod = null;
  }
  cached = mod ?? null;
  return cached;
}

function ensureAndroidChannel(Notifications: NotificationsModule) {
  if (Platform.OS !== 'android') return Promise.resolve();
  return Notifications.setNotificationChannelAsync('default', {
    name: 'Notifications',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#10583F',
  });
}

// Action categories — the backend tags payment/approval pushes with these
// categoryIds and the OS renders the buttons. Taps arrive in PushRegistrar
// with `actionIdentifier` set.
const NOTIFICATION_CATEGORIES: { id: string; actions: { identifier: string; title: string }[] }[] = [
  {
    id: 'payment-due',
    actions: [
      { identifier: 'pay-now', title: 'Pay now' },
      { identifier: 'later', title: 'Later' },
    ],
  },
  {
    id: 'approval-request',
    actions: [{ identifier: 'review', title: 'Review' }],
  },
];

async function ensureNotificationCategories(Notifications: NotificationsModule) {
  for (const cat of NOTIFICATION_CATEGORIES) {
    try {
      await Notifications.setNotificationCategoryAsync(cat.id, cat.actions.map((a) => ({
        identifier: a.identifier,
        buttonTitle: a.title,
        options: { opensAppToForeground: a.identifier !== 'later' },
      })));
    } catch { /* category registration is best-effort */ }
  }
}

/**
 * Request permission, fetch the Expo push token and register it with the
 * backend. Safe to call repeatedly — registration upserts by token.
 * Returns the token, or null when unavailable (simulator, denied, web,
 * or a binary without the notifications native module).
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  const Notifications = getNotifications();
  if (!Notifications || !Device.isDevice) return null;

  await ensureNotificationCategories(Notifications);

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });

  await ensureAndroidChannel(Notifications);

  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== 'granted') return null;

  try {
    const projectId =
      (Constants.expoConfig?.extra as any)?.eas?.projectId ??
      (Constants.easConfig as any)?.projectId;
    const tokenResponse = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = tokenResponse.data;
    if (!token) return null;

    await api.post('/notifications/devices', {
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      deviceName: Device.deviceName || Device.modelName || null,
    });
    return token;
  } catch {
    return null;
  }
}

export async function unregisterPushToken(token: string | null) {
  if (!token) return;
  try {
    await api.delete(`/notifications/devices/${encodeURIComponent(token)}`);
  } catch { /* best effort on logout */ }
}
