import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import api, { unwrap } from '../api/client';
import { queryClient } from '../api/queryClient';
import { resetWalletVisibility } from '../features/finance/walletVisibility';

type Workspace = {
  _id?: string;
  id?: string;
  name?: string;
  type?: string;
  role?: string;
  membershipId?: string;
  phoneNumber?: string;
  modules?: string[];
  config?: { terminology?: Record<string, string> };
  workspaceSettings?: Record<string, unknown>;
};
type User = { _id?: string; id?: string; name?: string; phone?: string; email?: string; [key: string]: any };
type AuthValue = {
  user: User | null; workspace: Workspace | null; workspaces: Workspace[]; loading: boolean;
  login: (identifier: string, password: string, channel: string) => Promise<any>;
  register: (payload: { name: string; phone: string; password: string; email?: string; channel: string }) => Promise<any>;
  sendOtp: (identifier: string, channel: string) => Promise<any>;
  verifyOtp: (identifier: string, otpCode: string, channel: string) => Promise<void>;
  selectWorkspace: (workspace: Workspace) => Promise<void>; refresh: () => Promise<void>; logout: () => Promise<void>;
  /** Store tokens from a non-password sign-in (e.g. Google) and load session. */
  loginWithTokens: (data: { accessToken: string; refreshToken?: string; user?: User | null }) => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);
const payload = <T,>(response: { data: any }) => response.data?.data ?? response.data as T;

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspaceState] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const list = unwrap<Workspace[]>(await api.get('/workspaces')) || [];
      setWorkspaces(list);
      const savedId = await SecureStore.getItemAsync('activeWorkspaceId');
      const selected = list.find((item) => String(item._id || item.id) === savedId) || list[0] || null;
      setWorkspaceState(selected);
      if (selected) await SecureStore.setItemAsync('activeWorkspaceId', String(selected._id || selected.id));
    } catch {
      setWorkspaces([]);
      setWorkspaceState(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    const token = await SecureStore.getItemAsync('accessToken');
    if (!token) { setUser(null); setWorkspaces([]); setWorkspaceState(null); return; }
    const me = unwrap<any>(await api.get('/auth/me'));
    setUser(me?.user ?? me);
    await loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let deviceId = await SecureStore.getItemAsync('securityDeviceId');
        if (!deviceId) {
          deviceId = `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`;
          await SecureStore.setItemAsync('securityDeviceId', deviceId);
        }
        await refresh();
      } catch {
        setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [refresh]);

  const login = useCallback(async (identifier: string, password: string, channel: string) => {
    const response = await api.post('/auth/login', { identifier, phone: identifier, password, channel });
    return payload<any>(response);
  }, []);
  const register = useCallback(async (input: { name: string; phone: string; password: string; email?: string; channel: string }) => {
    const response = await api.post('/auth/register', input);
    return payload<any>(response);
  }, []);
  const sendOtp = useCallback(async (identifier: string, channel: string) => {
    return payload<any>(await api.post('/auth/send-otp', { identifier, phone: identifier, channel }));
  }, []);
  const verifyOtp = useCallback(async (identifier: string, otpCode: string, channel: string) => {
    const data = payload<any>(await api.post('/auth/verify-otp', { identifier, phone: identifier, otpCode, channel }));
    if (!data?.accessToken) throw new Error('Sign in succeeded without an access token. Please try again.');
    await SecureStore.setItemAsync('accessToken', data.accessToken);
    if (data.refreshToken) await SecureStore.setItemAsync('refreshToken', data.refreshToken);
    setUser(data.user ?? null);
    await loadWorkspaceData();
  }, [loadWorkspaceData]);
  const loginWithTokens = useCallback(async (data: { accessToken: string; refreshToken?: string; user?: User | null }) => {
    if (!data?.accessToken) throw new Error('Sign in succeeded without an access token.');
    await SecureStore.setItemAsync('accessToken', data.accessToken);
    if (data.refreshToken) await SecureStore.setItemAsync('refreshToken', data.refreshToken);
    setUser(data.user ?? null);
    await loadWorkspaceData();
  }, [loadWorkspaceData]);
  const selectWorkspace = useCallback(async (next: Workspace) => {
    const id = String(next._id || next.id || '');
    if (!id) return;
    await SecureStore.setItemAsync('activeWorkspaceId', id);
    resetWalletVisibility();
    // Workspace switch is a hard boundary: cancel in-flight queries, then
    // drop the whole cache so no record from the previous workspace can be
    // rendered under the new one. Query keys are workspace-scoped, so even
    // responses that land after the clear write under the old workspace's
    // keys and stay invisible until the user switches back.
    await queryClient.cancelQueries();
    queryClient.clear();
    setWorkspaceState(next);
  }, []);
  const logout = useCallback(async () => {
    await Promise.all([SecureStore.deleteItemAsync('accessToken'), SecureStore.deleteItemAsync('refreshToken'), SecureStore.deleteItemAsync('activeWorkspaceId')]);
    resetWalletVisibility();
    queryClient.clear();
    setUser(null); setWorkspaceState(null); setWorkspaces([]);
  }, []);

  const value = useMemo(() => ({ user, workspace, workspaces, loading, login, register, sendOtp, verifyOtp, loginWithTokens, selectWorkspace, refresh, logout }), [user, workspace, workspaces, loading, login, register, sendOtp, verifyOtp, loginWithTokens, selectWorkspace, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
