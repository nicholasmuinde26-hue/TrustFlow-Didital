import { useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { MOBILE_NAV_REGISTRY, MobileNavItem, NavTab, WorkspaceShell } from './mobileNavRegistry';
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

type ModuleLabels = Record<string, string> | null;

// Resolve a registry label for the active shell, then apply the workspace's
// terminology.module_labels overrides — the same two layers the web nav uses
// (by(chama, burial) wording, then per-workspace custom labels).
function resolveLabel(item: MobileNavItem, shell: WorkspaceShell, moduleLabels: ModuleLabels): string {
  const raw = item.label;
  const base = typeof raw === 'string'
    ? raw
    : shell === 'burial'
      ? (raw.burial ?? raw.chama)
      : raw.chama;
  return (item.module && moduleLabels?.[item.module]) || base;
}

export function useMobileNav() {
  const { workspace } = useAuth();
  const { capabilities, isLoading: capabilitiesLoading } = useWorkspace();

  return useMemo(() => {
    const shell   = getShell(workspace?.type ?? capabilities?.workspaceType);
    const role    = (capabilities?.role ?? workspace?.role ?? 'member').toLowerCase().replace(' ', '_');
    const wsType  = workspace?.type ?? capabilities?.workspaceType ?? '';

    // Module truth comes from workspace capabilities — the same source the
    // burial/data hooks gate on. While capabilities are still loading we
    // fall back to the workspace payload's module list, and if neither is
    // available we treat modules as unknown (null = show all, matching the
    // web's hasModule(non-array) -> true) rather than an empty list that
    // would hide every module-gated destination.
    const modules: string[] | null =
      capabilities?.modules ?? workspace?.modules ?? null;
    const modulesLoading = capabilitiesLoading && capabilities === undefined;

    // terminology.module_labels — per-workspace display overrides.
    const terminology = (workspace?.config?.terminology ?? {}) as Record<string, any>;
    const moduleLabels: ModuleLabels = terminology.module_labels ?? null;

    // Contribution-group, business and unsupported workspaces get their
    // dedicated shell items plus Me; unsupported types get Me only — fail
    // cleanly instead of rendering dead chama menus.
    const shellBlocked = shell === 'group' || shell === 'business' || shell === 'unsupported';

    const visible = MOBILE_NAV_REGISTRY
      .filter(item => {
        if (shellBlocked) return item.tab === 'me' || item.shell === shell;
        // 1. Shell filter
        if (item.shell && item.shell !== shell) return false;
        // 2. Workspace type filter
        if (item.workspaceTypes && !item.workspaceTypes.includes(wsType)) return false;
        // 3. Module filter — only when the module list is actually known
        if (item.module && modules && !modules.includes(item.module)) return false;
        // 4. Role filter
        if (item.role && !item.role.includes(role)) return false;
        // 5. Permission-helper gate (same helpers as the web Permissions.js)
        if (item.gate && !item.gate(role, wsType)) return false;
        return true;
      })
      .map(item => ({ ...item, label: resolveLabel(item, shell, moduleLabels) }));

    const byTab = (tab: NavTab) => visible.filter(i => i.tab === tab);

    return {
      all: visible,
      byTab,
      shell,
      role,
      modulesLoading,
      isOfficial: isOfficial(workspace?.role ?? capabilities?.role, wsType || workspace?.type),
    };
  }, [workspace, capabilities, capabilitiesLoading]);
}

export type UseMobileNavResult = ReturnType<typeof useMobileNav>;

// Items returned by useMobileNav have their label fully resolved to a string
// (per-shell wording + terminology overrides applied).
export type ResolvedNavItem = Omit<MobileNavItem, 'label'> & { label: string };
