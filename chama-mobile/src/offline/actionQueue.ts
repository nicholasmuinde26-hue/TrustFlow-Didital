import * as SecureStore from 'expo-secure-store';
import api from '../api/client';

// Offline-safe action queue: mutations attempted while offline are stored
// here and replayed (in order) the next time the device is reachable.
// Only wire IDEMPOTENT actions — archive/read/delete style operations —
// never payments or anything with side effects that can't be retried.

export type QueuedAction = {
  id: string;
  label: string;
  method: 'post' | 'patch' | 'delete';
  url: string;
  body?: unknown;
  createdAt: number;
  status: 'pending' | 'sent' | 'failed';
};

const STORAGE_KEY = 'vc_offline_queue';
const MAX_ITEMS = 50;
// 'sent' receipts stay visible briefly so the UI can show the transition.
const SENT_TTL_MS = 10 * 60 * 1000;

let cache: QueuedAction[] | null = null;
const EMPTY: QueuedAction[] = [];
const listeners = new Set<() => void>();

/** Stable snapshot for useSyncExternalStore — returns a new array ref on
 *  every mutation so React sees the change. */
export function getQueueSnapshot(): QueuedAction[] {
  return cache ?? EMPTY;
}

function emit() {
  listeners.forEach((fn) => fn());
}

async function persist() {
  try {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(cache ?? []));
  } catch { /* best effort */ }
}

export async function loadQueue(): Promise<QueuedAction[]> {
  if (cache) return cache;
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    cache = raw ? (JSON.parse(raw) as QueuedAction[]) : [];
  } catch {
    cache = [];
  }
  // Drop stale 'sent' receipts on load.
  const cutoff = Date.now() - SENT_TTL_MS;
  cache = (cache ?? []).filter((a) => a.status !== 'sent' || a.createdAt > cutoff);
  emit();
  return cache;
}

export function subscribeQueue(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Only actions that are safe to replay automatically may be queued.
// Notifications are idempotent by nature; the burial-case report carries a
// client_report_id the backend dedupes on. Everything else — payments, STK,
// approvals, disbursements, status changes — must NEVER be queued: a replay
// could double-post money or resurrect a stale decision.
const QUEUEABLE: { method: QueuedAction['method']; pattern: RegExp }[] = [
  { method: 'patch', pattern: /^\/notifications\/read-all$/ },
  { method: 'patch', pattern: /^\/notifications\/[^/]+\/read$/ },
  { method: 'patch', pattern: /^\/notifications\/[^/]+\/archive$/ },
  { method: 'patch', pattern: /^\/notifications\/[^/]+\/unarchive$/ },
  { method: 'delete', pattern: /^\/notifications\/[^/]+$/ },
  { method: 'post', pattern: /^\/burial-chama\/cases$/ },
];

export function isQueueableAction(action: { method: string; url: string }): boolean {
  const path = action.url.split('?')[0];
  return QUEUEABLE.some((rule) => rule.method === action.method && rule.pattern.test(path));
}

export async function enqueueAction(action: Omit<QueuedAction, 'id' | 'createdAt' | 'status'>) {
  if (!isQueueableAction(action)) {
    console.warn(`[offline-queue] refused to queue non-idempotent action: ${action.method.toUpperCase()} ${action.url}`);
    return false;
  }
  const items = await loadQueue();
  items.unshift({
    ...action,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    status: 'pending',
  });
  cache = items.slice(0, MAX_ITEMS);
  await persist();
  emit();
  return true;
}

/** Replay pending actions in order. Network failures stay pending; HTTP
 *  errors (4xx/5xx with a response) are marked failed so they don't loop. */
export async function flushQueue(): Promise<void> {
  const items = await loadQueue();
  const pending = items.filter((a) => a.status === 'pending');
  if (pending.length === 0) return;

  for (const action of pending) {
    try {
      if (action.method === 'post') await api.post(action.url, action.body);
      else if (action.method === 'patch') await api.patch(action.url, action.body);
      else await api.delete(action.url);
      action.status = 'sent';
      action.createdAt = Date.now(); // restart the sent-receipt TTL
    } catch (err: any) {
      if (err?.response) {
        // Server answered — retrying won't help.
        action.status = 'failed';
      }
      // No response = still offline; leave pending and stop the flush.
      if (!err?.response) break;
    }
  }
  // New array ref so subscribers re-render with updated statuses.
  cache = [...items];
  await persist();
  emit();
}

export async function clearSentActions() {
  const items = await loadQueue();
  cache = items.filter((a) => a.status !== 'sent');
  await persist();
  emit();
}
