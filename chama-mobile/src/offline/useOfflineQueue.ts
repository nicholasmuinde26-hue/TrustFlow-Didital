import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useNetworkState } from 'expo-network';
import {
  flushQueue,
  getQueueSnapshot,
  loadQueue,
  subscribeQueue,
  type QueuedAction,
} from './actionQueue';

/** Reactive view of the offline action queue. */
export function useOfflineQueue(): QueuedAction[] {
  const items = useSyncExternalStore(subscribeQueue, getQueueSnapshot, getQueueSnapshot);
  useEffect(() => { void loadQueue(); }, []);
  return items;
}

/** Flushes the queue whenever connectivity returns. Mount once in root layout. */
export default function OfflineQueueSync() {
  const network = useNetworkState();
  const wasOffline = useRef(false);

  useEffect(() => {
    if (network.isConnected === false) {
      wasOffline.current = true;
      return;
    }
    if (network.isConnected === true && wasOffline.current) {
      wasOffline.current = false;
      void flushQueue();
    }
  }, [network.isConnected]);

  // Also flush on mount — covers "queued while the app was killed".
  useEffect(() => {
    if (network.isConnected !== false) void flushQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
