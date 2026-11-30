import { Ionicons } from '@expo/vector-icons';

export const NOTIF_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  financial: 'wallet-outline',
  membership: 'people-outline',
  governance: 'hammer-outline',
  burial: 'flower-outline',
  approval: 'checkmark-done-outline',
  alert: 'warning-outline',
  system: 'notifications-outline',
};

export function notifCategory(item: any): string {
  return String(item?.category || 'system');
}

export function notifIcon(item: any): keyof typeof Ionicons.glyphMap {
  return NOTIF_ICONS[notifCategory(item)] || 'notifications-outline';
}

export function notifId(item: any): string {
  return String(item?._id || item?.id || '');
}

// Chat messages and announcements arrive through the same Notification
// pipeline, but members expect them in their own sections — the bell feed
// only carries platform/system notices.
export const isChatNotice = (n: any) =>
  n?.notification_type === 'CHAT_MESSAGE_RECEIVED' ||
  n?.metadata?.type === 'chat_message' ||
  n?.type === 'chat_message';
export const isAnnouncementNotice = (n: any) =>
  n?.notification_type === 'ANNOUNCEMENT_CREATED' ||
  n?.notification_type === 'RESOLUTION_CREATED' ||
  n?.metadata?.type === 'announcement' ||
  n?.type === 'announcement';

export function isNotifUnread(item: any): boolean {
  return !item?.read && item?.state !== 'read';
}

export function timeAgo(value?: string): string {
  if (!value) return '';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Date.now() - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(value).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

export function fullStamp(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
