import api, { unwrap } from '../../api/client';

/**
 * Server-side notification preferences — mirrors the web app's
 * /notifications/preferences/* endpoints. These are account-level
 * (not device-local appSettings): channel defaults, per-category
 * overrides, quiet hours and do-not-disturb.
 */

export type ChannelPrefs = {
  in_app?: boolean;
  toast?: boolean;
  push?: boolean;
  sms?: boolean;
  whatsapp?: boolean;
  email?: boolean;
};

export type NotificationPreferences = {
  default_channels?: ChannelPrefs;
  category_preferences?: Record<string, ChannelPrefs>;
  quiet_hours?: { enabled?: boolean; start_time?: string; end_time?: string; timezone?: string };
  do_not_disturb?: { enabled?: boolean; until?: string | null };
  mobile_settings?: { sound_enabled?: boolean; [k: string]: any };
  email_settings?: { digest_frequency?: string; [k: string]: any };
  sms_settings?: { [k: string]: any };
};

export const CHANNELS: { key: keyof ChannelPrefs; label: string }[] = [
  { key: 'in_app', label: 'In-app' },
  { key: 'toast', label: 'Pop-up' },
  { key: 'push', label: 'Push' },
  { key: 'sms', label: 'SMS' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'email', label: 'Email' },
];

export const CATEGORIES = ['financial', 'membership', 'governance', 'burial', 'system', 'approval', 'alert'];

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const res = unwrap<any>(await api.get('/notifications/preferences'));
  return (res?.data ?? res ?? {}) as NotificationPreferences;
}

export async function updateDefaultChannels(channelPreferences: ChannelPrefs) {
  await api.patch('/notifications/preferences/channels', { channelPreferences });
}

export async function updateCategoryPreferences(category: string, prefs: ChannelPrefs) {
  await api.patch(`/notifications/preferences/category/${category}`, { categoryPreferences: prefs });
}

export async function updateQuietHours(settings: { enabled: boolean; start_time?: string; end_time?: string; timezone?: string }) {
  await api.patch('/notifications/preferences/quiet-hours', { quietHoursSettings: settings });
}

export async function updateDoNotDisturb(enabled: boolean, until?: string | null) {
  await api.patch('/notifications/preferences/do-not-disturb', { enabled, until });
}

export async function updateMobileSettings(settings: Record<string, any>) {
  await api.patch('/notifications/preferences/mobile', { mobileSettings: settings });
}

export async function updateEmailSettings(settings: Record<string, any>) {
  await api.patch('/notifications/preferences/email', { emailSettings: settings });
}
