import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { authenticateWithBiometrics } from '../../leadership/biometrics';

// ─────────────────────────────────────────────────────────────────────────────
// Shared wallet-visibility store — one reveal state for every balance figure.
//
// Rules (mobile money spec):
//   • Masked by default; the user's last choice is remembered.
//   • Revealing requires biometrics / device passcode (viewing only — the
//     server-side wallet PIN still gates money movement).
//   • Re-masks when the app backgrounds and after ~30s idle.
//   • Session-scoped: a cold start always begins masked; the stored choice is
//     only re-applied after a successful biometric unlock this session.
// ─────────────────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'wallet_balance_visible';
const IDLE_MASK_MS = 30_000;
const IDLE_CHECK_MS = 5_000;

let revealed = false;
let loaded = false;
let sessionUnlocked = false; // biometric passed at least once this app session
let lastActivity = Date.now();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((fn) => fn());

function setRevealed(next: boolean) {
  if (revealed === next) return;
  revealed = next;
  lastActivity = Date.now();
  emit();
}

function mask() {
  setRevealed(false);
}

function noteActivity() {
  lastActivity = Date.now();
}

async function persistVisible(value: boolean) {
  try {
    await SecureStore.setItemAsync(STORAGE_KEY, value ? '1' : '0');
  } catch { /* persistence is best-effort */ }
}

async function loadPreference() {
  if (loaded) return;
  loaded = true;
  try {
    const stored = await SecureStore.getItemAsync(STORAGE_KEY);
    // "Hide balances by default" (Settings > Security) skips restoring a
    // previously revealed state — balances stay masked until re-unlocked.
    const prefsRaw = await SecureStore.getItemAsync('app_preferences').catch(() => null);
    const alwaysMask = prefsRaw ? Boolean((JSON.parse(prefsRaw) as any)?.maskBalancesDefault) : false;
    // Remember the choice, but never auto-reveal without this session's
    // biometric unlock — the device may have been handed to someone else.
    if (stored === '1' && sessionUnlocked && !alwaysMask) setRevealed(true);
  } catch { /* stay masked */ }
}

// Global lifecycle: mask on background, mask after idle. Registered once when
// the first subscriber mounts.
let lifecycleStarted = false;
function ensureLifecycle() {
  if (lifecycleStarted) return;
  lifecycleStarted = true;

  AppState.addEventListener('change', (state) => {
    if (state !== 'active') {
      mask();
    } else {
      noteActivity();
      void loadPreference();
    }
  });

  setInterval(() => {
    if (revealed && Date.now() - lastActivity > IDLE_MASK_MS) mask();
  }, IDLE_CHECK_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ensureLifecycle();
  void loadPreference();
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  return revealed;
}

/** Mark biometric success for this session (called by toggle). */
export function markWalletSessionUnlocked() {
  sessionUnlocked = true;
}

/**
 * Reveal/hide toggle. Revealing prompts biometrics (or device passcode);
 * hiding is instant. `reason` is the biometric prompt message.
 */
export async function toggleWalletVisibility(reason: string): Promise<void> {
  if (revealed) {
    setRevealed(false);
    void persistVisible(false);
    return;
  }
  const ok = await authenticateWithBiometrics(reason);
  if (!ok) return;
  markWalletSessionUnlocked();
  setRevealed(true);
  void persistVisible(true);
}

/** Force mask — e.g. on logout / workspace switch. */
export function resetWalletVisibility() {
  sessionUnlocked = false;
  mask();
}

/** Call from touch handlers to keep the idle timer alive while in use. */
export function walletActivity() {
  noteActivity();
}

/** React hook — every balance surface shares this single state. */
export function useWalletVisibility(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** Format a money figure, or bullets when the balance is hidden. */
export function maskAmount(value: number | string | null | undefined, hidden: boolean): string {
  if (!hidden) {
    const n = typeof value === 'string' ? Number(value) : value;
    return n == null || Number.isNaN(n) ? '—' : `KES ${Number(n).toLocaleString('en-KE')}`;
  }
  return '••••••';
}
