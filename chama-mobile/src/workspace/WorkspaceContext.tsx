import React, { createContext, useContext, useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspaceCapabilities, WorkspaceCapabilities } from '../navigation/useWorkspaceCapabilities';
import { canViewLeadershipDesk } from '../permissions/permissions';

type WorkspaceContextType = {
  activeWorkspace: any;
  capabilities: WorkspaceCapabilities | undefined;
  isLoading: boolean;
  role: string;
  isOfficial: boolean;
  type: string;
  membershipId: string | undefined;
  modules: string[];
  hasModule: (mod: string) => boolean;
  can: (action: string) => boolean;
  isReadOnly: boolean;
  refetchCapabilities: () => void;
};

const WorkspaceContext = createContext<WorkspaceContextType | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { workspace } = useAuth();
  const { capabilities, isLoading, can, isReadOnly, refetch } = useWorkspaceCapabilities();

  const value = useMemo(() => {
    const modules = capabilities?.modules || workspace?.modules || [];
    const role = capabilities?.role || workspace?.role || 'member';
    // Prefer the /workspaces payload — it distinguishes burial-chama from
    // chama; capabilities.workspaceType historically collapsed both to
    // 'chama' (backend now reports the real type too).
    const wsType = workspace?.type || capabilities?.workspaceType || 'chama';
    const isOfficial = canViewLeadershipDesk(role, wsType);
    return {
      activeWorkspace: workspace,
      capabilities,
      isLoading,
      role,
      isOfficial,
      type: wsType,
      membershipId: workspace?.membershipId,
      modules,
      hasModule: (mod: string) => modules.includes(mod),
      can,
      isReadOnly,
      refetchCapabilities: refetch,
    };
  }, [workspace, capabilities, isLoading, can, isReadOnly, refetch]);

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within a WorkspaceProvider');
  return ctx;
}
