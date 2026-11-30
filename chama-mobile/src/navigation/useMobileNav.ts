import { useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { MOBILE_NAV_REGISTRY, NavTab, WorkspaceShell } from './mobileNavRegistry';
import { canViewLeadershipDesk } from '../permissions/permissions';

export function getShell(type?: string): WorkspaceShell {
  if (type === 'burial-chama') return 'burial';
  if (type === 'contribution-group') return 'group';
  if (type === 'chama') return 'chama';
  if (type === 'business') return 'business';
  // Unknown workspace types have no mobile experience yet —
  // block cleanly instead of showing a broken chama menu.
  return 'unsupported';
}

export function isOfficial(role?: string, type?: string): boolean {
  return canViewLeadershipDesk(role, type);
}

export function useMobileNav() {
  const { workspace } = useAuth();

  return useMemo(() => {
    const shell   = getShell(workspace?.type);
    const role    = (workspace?.role ?? 'member').toLowerCase().replace(' ', '_');
    const modules = workspace?.modules ?? null; // null = no info, show all

    // Contribution-group, business and unsupported workspaces get their
    // dedicated shell items plus Me; unsupported types get Me only — fail
    // cleanly instead of rendering dead chama menus.
    const shellBlocked = shell === 'group' || shell === 'business' || shell === 'unsupported';

    const visible = MOBILE_NAV_REGISTRY.filter(item => {
      if (shellBlocked) return item.tab === 'me' || item.shell === shell;
      // 1. Shell filter
      if (item.shell && item.shell !== shell) return false;
      // 2. Workspace type filter
      if (item.workspaceTypes && !item.workspaceTypes.includes(workspace?.type ?? '')) return false;
      // 3. Module filter — if modules list exists, item's module must be in it
      if (item.module && modules && !modules.includes(item.module)) return false;
      // 4. Role filter
      if (item.role && !item.role.includes(role)) return false;
      // 5. Permission-helper gate (same helpers as the web Permissions.js)
      if (item.gate && !item.gate(role, workspace?.type ?? '')) return false;
      return true;
    });

    const byTab = (tab: NavTab) => visible.filter(i => i.tab === tab);

    return {
      all: visible,
      byTab,
      shell,
      role,
      isOfficial: isOfficial(workspace?.role, workspace?.type),
    };
  }, [workspace]);
}

export type UseMobileNavResult = ReturnType<typeof useMobileNav>;
