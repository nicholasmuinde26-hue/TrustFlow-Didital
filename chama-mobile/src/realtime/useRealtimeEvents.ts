import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import api, { getFreshAccessToken } from '../api/client';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { useI18n } from '../i18n/LanguageContext';
import { toastApi } from '../components/DialogHost';
import { isChatNotice } from '../features/notifications/meta';

/**
 * App-wide realtime listener. The backend auto-joins every authenticated
 * socket to the user's personal room (`user:{id}`) plus all workspace
 * rooms, and emits:
 *   - chat:new            → workspace messages AND direct messages
 *   - notification:new    → every persisted Notification row
 *   - toast:new           → lightweight toast payloads
 *
 * This hook keeps the React Query caches fresh instantly (no polling
 * delay) and surfaces toasts for DMs and notifications wherever the
 * member is in the app.
 */
export function useRealtimeEvents() {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  // Refs keep socket handlers stable — no reconnect on workspace/language
  // change, handlers always read the latest values.
  const wsRef = useRef(workspaceId);
  const tRef = useRef(t);

  useEffect(() => {
    wsRef.current = workspaceId;
    tRef.current = t;
  }, [workspaceId, t]);

  useEffect(() => {
    let socket: Socket | null = null;
    let cancelled = false;

    (async () => {
      const token = await getFreshAccessToken();
      if (!token || cancelled) return;

      const base = (api.defaults.baseURL || '').replace(/\/api(\/v\d+)?\/?$/, '');
      socket = io(base, {
        auth: (cb) => {
          void getFreshAccessToken().then((tok) => cb(tok ? { token: tok } : {}));
        },
        transports: ['websocket', 'polling'],
      });

      socket.on('chat:new', (msg: any) => {
        // Direct messages → refresh DM caches + toast the sender.
        if (msg?.conversation_type === 'direct') {
          queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
          queryClient.invalidateQueries({ queryKey: ['dm-thread'] });
          const senderName = msg?.sender?.name || tRef.current('memberFallback');
          const preview = String(msg?.message || '').slice(0, 80);
          toastApi.info(
            preview
              ? tRef.current('dmToastNew', { name: senderName }) + ` — ${preview}`
              : tRef.current('dmToastNew', { name: senderName })
          );
          return;
        }

        // Workspace chat → same instant-cache push the inbox used to do.
        const wid = wsRef.current;
        if (!wid || String(msg?.workspace_id) !== String(wid)) return;
        queryClient.setQueryData(['workspace-chat', wid], (old: any) => {
          const arr = Array.isArray(old) ? old : [];
          const id = msg?._id || msg?.id;
          if (id && arr.some((m: any) => String(m._id || m.id) === String(id))) return old;
          return [msg, ...arr];
        });
        queryClient.invalidateQueries({ queryKey: ['workspace-chat', wid] });

        // Toast every incoming workspace message app-wide — the Inbox tab
        // badge and this toast always move together.
        const senderName =
          msg?.sender?.name || msg?.sender?.user?.name || msg?.sender_name ||
          msg?.user?.name || tRef.current('memberFallback');
        const preview = String(msg?.message || msg?.body || '').slice(0, 80);
        toastApi.info(
          preview
            ? `${tRef.current('dmToastNew', { name: senderName })} — ${preview}`
            : tRef.current('dmToastNew', { name: senderName })
        );
      });

      socket.on('notification:new', (n: any) => {
        // Bell feed + badges refresh instantly.
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['announcements'] });
        // Chat messages toast via chat:new; everything else — including
        // announcement notices — toasts here so the Inbox badge and the
        // toast always move together.
        if (isChatNotice(n)) return;
        const title = String(n?.title || n?.body || n?.message || '').trim();
        if (title) toastApi.info(title.slice(0, 140));
      });

      socket.on('toast:new', (payload: any) => {
        const text = String(payload?.title || payload?.message || payload?.body || '').trim();
        if (text) toastApi.info(text.slice(0, 140));
      });
    })();

    return () => {
      cancelled = true;
      socket?.disconnect();
    };
  }, [queryClient]);
}

/** Mount once in the root layout — renders nothing. */
export function RealtimeEvents() {
  useRealtimeEvents();
  return null;
}
