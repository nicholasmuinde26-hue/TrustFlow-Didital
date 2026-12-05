import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import SHARED_ROLES from '../../../shared/roles.json';
import api, { unwrap } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export type WorkspaceCapabilities = {
  workspaceId: string;
  workspaceType: 'chama' | 'burial-chama' | 'business' | 'contribution-group';
  role: string;
  isOfficial: boolean;
  modules: string[];
  allowedActions: string[];
  lockedModules: string[];
  billing: {
    status: 'active' | 'trial' | 'grace_period' | 'past_due' | 'cancelled';
    plan: string;
    isReadOnly: boolean;
  };
  navigation: {
    visibleTabs: string[];
    showOfficialDesk: boolean;
  };
};

export function useWorkspaceCapabilities() {
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;

  const query = useQuery<WorkspaceCapabilities>({
    queryKey: ['workspace-capabilities', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      try {
        return unwrap<WorkspaceCapabilities>(
          await api.get(`/workspaces/${workspaceId}/capabilities`)
        );
      } catch (error) {
        // A real HTTP response (404/500/…) means the contract broke — surface
        // it instead of masking it behind a fabricated capability set.
        if (axios.isAxiosError(error) && error.response) {
          console.warn(
            `[capabilities] GET /workspaces/${workspaceId}/capabilities -> ${error.response.status}`
          );
          throw error;
        }
        // Network failure only (offline, DNS, timeout): deny-by-default
        // fallback: view-only actions. Sensitive grants
        // (approve_loan, record_contribution…) must come from the real
        // capabilities endpoint — never invented client-side.
        const role = (workspace?.role || 'member').toLowerCase();
        const isOfficial = SHARED_ROLES.capabilitiesOfficials.includes(role);
        const modules = workspace?.modules || ['finance_core', 'contributions', 'loans', 'members'];
        const allowedActions = ['view_wallet', 'view_statements', 'pay_contribution_stk'];
        return {
          workspaceId: String(workspaceId),
          workspaceType: (workspace?.type || 'chama') as any,
          role,
          isOfficial,
          modules,
          allowedActions,
          lockedModules: [],
          billing: {
            status: 'active',
            plan: 'standard',
            // Offline fallback is view-only: mutating capabilities must come
            // from the authoritative endpoint, never assumed while offline.
            isReadOnly: true,
          },
          navigation: {
            visibleTabs: ['home', 'money', 'chama', 'inbox', 'me'],
            showOfficialDesk: isOfficial,
          },
        };
      }
    },
    staleTime: 60_000,
  });

  const can = (action: string): boolean => {
    return Boolean(query.data?.allowedActions?.includes(action));
  };

  const isModuleLocked = (mod: string): boolean => {
    return Boolean(query.data?.lockedModules?.includes(mod)) || Boolean(query.data?.billing?.isReadOnly);
  };

  return {
    capabilities: query.data,
    isLoading: query.isLoading,
    can,
    isModuleLocked,
    isReadOnly: Boolean(query.data?.billing?.isReadOnly),
    refetch: query.refetch,
  };
}
