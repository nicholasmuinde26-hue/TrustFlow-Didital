import axios, { create } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import {
  readDeskToken,
  requestStepUpToken,
  clearDeskToken,
  STEP_UP_CODES,
  DESK_SESSION_DEAD_CODES,
} from '../leadership/leadershipBridge';

const baseURL = process.env.EXPO_PUBLIC_API_URL?.trim();

if (!baseURL) {
  console.warn('Set EXPO_PUBLIC_API_URL in chama-mobile/.env before signing in.');
}

const api = create({
  baseURL: baseURL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

const AUTH_PATHS = ['/auth/login', '/auth/send-otp', '/auth/verify-otp', '/auth/refresh'];
let refreshing: Promise<string> | null = null;

async function doRefreshAccessToken(): Promise<string> {
  const refreshToken = await SecureStore.getItemAsync('refreshToken');
  if (!refreshToken) throw new Error('No refresh token');
  const response = await axios.post(`${api.defaults.baseURL}/auth/refresh`, { refreshToken });
  const data = response.data?.data || response.data;
  if (!data?.accessToken) throw new Error('Refresh did not return an access token');
  await SecureStore.setItemAsync('accessToken', data.accessToken);
  if (data.refreshToken) await SecureStore.setItemAsync('refreshToken', data.refreshToken);
  return data.accessToken as string;
}

/** Deduped refresh — shared by the axios interceptor and socket auth. */
function refreshAccessToken(): Promise<string> {
  refreshing ??= doRefreshAccessToken().finally(() => { refreshing = null; });
  return refreshing;
}

function jwtExpiresAtMs(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

const TOKEN_EXPIRY_MARGIN_MS = 60_000;

/**
 * Returns a usable access token for non-axios consumers (sockets). Refreshes
 * proactively when the stored JWT is expired or about to expire. Falls back
 * to the stored token when refresh fails — the server stays the authority.
 */
export async function getFreshAccessToken(): Promise<string | null> {
  const token = await SecureStore.getItemAsync('accessToken');
  if (!token) return null;
  const expiresAt = jwtExpiresAtMs(token);
  if (expiresAt === null || expiresAt - Date.now() > TOKEN_EXPIRY_MARGIN_MS) return token;
  try {
    return await refreshAccessToken();
  } catch {
    return token;
  }
}

api.interceptors.request.use(async (config) => {
  const [token, deviceId] = await Promise.all([
    SecureStore.getItemAsync('accessToken'),
    SecureStore.getItemAsync('securityDeviceId'),
  ]);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (deviceId) config.headers['X-Device-Id'] = deviceId;
  // Leadership Desk second factor. A step-up retry sets its own header
  // and must not be overwritten by the desk token.
  if (!config.headers['X-Leadership-Token']) {
    const leadershipToken = readDeskToken();
    if (leadershipToken) config.headers['X-Leadership-Token'] = leadershipToken;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    const url = request?.url || '';

    // Leadership Desk codes run BEFORE the access-token refresh block —
    // these are also 401s and must not be mistaken for an expired token.
    const leadershipCode = error.response?.data?.code;
    if (leadershipCode && STEP_UP_CODES.includes(leadershipCode)) {
      if (request?._leadershipStepUpRetried) return Promise.reject(error);
      const chamaId = request?.url?.match(/\/chamas\/([^/]+)/)?.[1];
      try {
        const stepUpToken = await requestStepUpToken({
          action: error.response?.data?.stepUpAction,
          chamaId,
          message: error.response?.data?.message,
        });
        request._leadershipStepUpRetried = true;
        request.headers = { ...request.headers, 'X-Leadership-Token': stepUpToken };
        return api(request);
      } catch (promptError: any) {
        promptError.leadershipCancelled = true;
        return Promise.reject(promptError);
      }
    }
    if (leadershipCode && DESK_SESSION_DEAD_CODES.includes(leadershipCode)) {
      clearDeskToken();
    }

    if (error.response?.status !== 401 || !request || request._retry || AUTH_PATHS.some((path) => url.includes(path))) {
      return Promise.reject(error);
    }

    request._retry = true;
    try {
      const token = await refreshAccessToken();
      request.headers.Authorization = `Bearer ${token}`;
      return api(request);
    } catch (refreshError) {
      await Promise.all([
        SecureStore.deleteItemAsync('accessToken'),
        SecureStore.deleteItemAsync('refreshToken'),
      ]);
      router.replace('/(auth)/login');
      return Promise.reject(refreshError);
    }
  },
);

export const unwrap = <T,>(response: { data: any }): T => response.data?.data ?? response.data;
export default api;
