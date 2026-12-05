import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../../api/client';

/**
 * Shared notifications feed — the inbox tab and the notification detail
 * screen read the same queryKey so the detail page resolves an item from
 * cache (or fetches it once) without a dedicated endpoint.
 * Pass `archived: true` for the archived-notices view.
 */
export function useNotifications(workspaceId?: string, opts?: { archived?: boolean; enabled?: boolean }) {
  const archived = Boolean(opts?.archived);
  return useQuery({
    queryKey: ['notifications', workspaceId, archived ? 'archived' : 'active'],
    enabled: Boolean(workspaceId) && opts?.enabled !== false,
    queryFn: async () => {
      const res = unwrap<any>(await api.get('/notifications/all', {
        params: { workspaceId, limit: 100, ...(archived ? { archived: '1' } : {}) },
      }));
      const arr = Array.isArray(res) ? res : Array.isArray(res?.notifications) ? res.notifications : Array.isArray(res?.data) ? res.data : [];
      return arr as any[];
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
  });
}
