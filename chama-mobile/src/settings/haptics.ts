import * as RealHaptics from 'expo-haptics';
import { getAppSettings } from './appSettings';

// ─────────────────────────────────────────────────────────────────────────────
// Drop-in replacement for `expo-haptics` that respects the member's
// "Haptic feedback" setting in App Settings. Import this instead of
// 'expo-haptics' — the exported surface matches what the app uses.
// ─────────────────────────────────────────────────────────────────────────────

export const ImpactFeedbackStyle = RealHaptics.ImpactFeedbackStyle;
export const NotificationFeedbackType = RealHaptics.NotificationFeedbackType;

const enabled = () => getAppSettings().haptics;

export function impactAsync(
  style: RealHaptics.ImpactFeedbackStyle = RealHaptics.ImpactFeedbackStyle.Light
): Promise<void> {
  return enabled() ? RealHaptics.impactAsync(style) : Promise.resolve();
}

export function notificationAsync(
  type: RealHaptics.NotificationFeedbackType = RealHaptics.NotificationFeedbackType.Success
): Promise<void> {
  return enabled() ? RealHaptics.notificationAsync(type) : Promise.resolve();
}

export async function selectionAsync(): Promise<void> {
  return enabled() ? RealHaptics.selectionAsync() : Promise.resolve();
}

export async function performAndroidHapticsAsync(
  ...args: Parameters<typeof RealHaptics.performAndroidHapticsAsync>
): Promise<void> {
  return enabled() ? RealHaptics.performAndroidHapticsAsync(...args) : Promise.resolve();
}
