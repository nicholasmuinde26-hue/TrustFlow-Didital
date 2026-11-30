import { useCallback, useEffect, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import api, { unwrap } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { setDeskToken, clearDeskToken } from './leadershipBridge';

const SESSION_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes session
const LEGACY_PIN_KEY = (workspaceId?: string) => `leadership_pin_${workspaceId}`;

export function usePinSession() {
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [sessionExpiry, setSessionExpiry] = useState<number | null>(null);
  const [hasPinConfigured, setHasPinConfigured] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);

  // Check backend PIN status
  const checkPinSetup = useCallback(async () => {
    if (!workspaceId) return;
    try {
      setLoading(true);
      const res = unwrap<any>(await api.get(`/chamas/${workspaceId}/leadership/pin/status`));
      setHasPinConfigured(Boolean(res?.hasPin ?? res?.configured ?? true));
    } catch {
      // If endpoint fails or non-chama, default to configured
      setHasPinConfigured(true);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    // Defer so the async state updates don't run synchronously in the effect.
    const t = setTimeout(() => { void checkPinSetup(); }, 0);
    // Remove any PINs persisted by older app versions — the desk PIN must
    // never live on the device.
    SecureStore.deleteItemAsync(LEGACY_PIN_KEY(workspaceId)).catch(() => {});
    return () => clearTimeout(t);
  }, [checkPinSetup, workspaceId]);

  // Lock when app goes to background
  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (nextAppState.match(/inactive|background/)) {
        setIsAuthenticated(false);
        setSessionExpiry(null);
        clearDeskToken();
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, []);

  // Lock if session timer expires
  useEffect(() => {
    if (!isAuthenticated || !sessionExpiry) return;
    const timeLeft = sessionExpiry - Date.now();
    const timer = setTimeout(() => {
      setIsAuthenticated(false);
      setSessionExpiry(null);
      clearDeskToken();
    }, Math.max(timeLeft, 0));

    return () => clearTimeout(timer);
  }, [isAuthenticated, sessionExpiry]);

  const verifyPin = async (inputPin: string): Promise<boolean> => {
    // Backend unlock is the ONLY path — no local fallback. Offline or a
    // failed call must not open the desk.
    if (!workspaceId) return false;
    try {
      const response = await api.post(`/chamas/${workspaceId}/leadership/unlock`, {
        pin: inputPin,
      });
      const data = unwrap<any>(response);
      const token = data?.token || data?.sessionToken;
      if (token) {
        setDeskToken(token);
        setIsAuthenticated(true);
        setSessionExpiry(Date.now() + SESSION_EXPIRY_MS);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const setupPin = async (newPin: string, currentPin?: string): Promise<void> => {
    if (!workspaceId) return;
    // First-time setup uses POST {pin}; changing a known PIN uses
    // PATCH {currentPin, newPin} — same as the web.
    const endpoint = hasPinConfigured ? 'patch' : 'post';
    const body = hasPinConfigured ? { currentPin, newPin } : { pin: newPin };
    const res = unwrap<any>(await api[endpoint](`/chamas/${workspaceId}/leadership/pin`, body));
    const token = res?.token || res?.sessionToken;
    if (token) setDeskToken(token);
    setHasPinConfigured(true);
    setIsAuthenticated(true);
    setSessionExpiry(Date.now() + SESSION_EXPIRY_MS);
  };

  const lock = () => {
    setIsAuthenticated(false);
    setSessionExpiry(null);
    clearDeskToken();
  };

  return {
    isAuthenticated,
    hasPinConfigured,
    loading,
    verifyPin,
    setupPin,
    lock,
  };
}
