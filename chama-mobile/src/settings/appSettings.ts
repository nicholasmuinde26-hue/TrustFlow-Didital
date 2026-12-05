import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

// ─────────────────────────────────────────────────────────────────────────────
// App preferences store — device-local toggles the member controls from
// Settings. Persisted as one JSON blob in SecureStore; every screen reads
// through useAppSettings() so changes apply instantly app-wide.
// ─────────────────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'app_preferences';

export type AppSettings = {
  /** Swipe left/right on the bottom tabs to move between them. */
  swipeTabs: boolean;
  /** Vibration feedback on taps and confirmations. */
  haptics: boolean;
  /** Show the AI assistant entry point on the Inbox tab. */
  showAssistant: boolean;
  /** Require biometric/device-credential unlock when opening the app
   *  and returning from the background. */
  appLock: boolean;
  /** Always start cold launches with balances masked — never restore a
   *  previously revealed state, even after a biometric unlock. */
  maskBalancesDefault: boolean;
  /** Member's preferred M-Pesa number, used to prefill payment sheets. */
  defaultMpesaPhone: string;
};

export const DEFAULT_SETTINGS: AppSettings = {
  swipeTabs: true,
  haptics: true,
  showAssistant: true,
  appLock: true,
  maskBalancesDefault: false,
  defaultMpesaPhone: '',
};

let settings: AppSettings = { ...DEFAULT_SETTINGS };
let loaded = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((fn) => fn());

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      settings = { ...DEFAULT_SETTINGS, ...parsed };
      emit();
    }
  } catch { /* keep defaults */ }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void load();
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  return settings;
}

/** Non-hook read for modules outside React (e.g. the haptics wrapper). */
export function getAppSettings(): AppSettings {
  void load();
  return settings;
}

export function setAppSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
  settings = { ...settings, [key]: value };
  emit();
  SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(settings)).catch(() => {});
}

/** React hook — re-renders on any preference change. */
export function useAppSettings(): AppSettings {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_SETTINGS);
}
