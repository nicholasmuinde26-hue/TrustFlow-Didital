// Read-only "view as user" session helpers.
//
// When an admin starts impersonation we swap the member access token into
// localStorage (where api.js reads it) and stash the admin's real tokens in
// sessionStorage. The impersonation JWT is restricted to GET/HEAD by the
// backend, expires in 15 minutes, and cannot be refreshed — exiting restores
// the admin session exactly as it was.

const FLAG_KEY = "impersonationSession";
const REAL_ACCESS_KEY = "adminRealAccessToken";
const REAL_REFRESH_KEY = "adminRealRefreshToken";

export function getImpersonation() {
  try {
    const raw = sessionStorage.getItem(FLAG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function isImpersonating() {
  const session = getImpersonation();
  return Boolean(session && session.expiresAt > Date.now());
}

export function startImpersonationSession({ token, user }) {
  sessionStorage.setItem(REAL_ACCESS_KEY, localStorage.getItem("accessToken") || "");
  sessionStorage.setItem(REAL_REFRESH_KEY, localStorage.getItem("refreshToken") || "");
  sessionStorage.setItem(
    FLAG_KEY,
    JSON.stringify({ userName: user?.name || user?.email || "member", expiresAt: Date.now() + 15 * 60 * 1000 })
  );
  localStorage.setItem("accessToken", token);
  localStorage.removeItem("refreshToken"); // imp tokens can't refresh; don't let a refresh resurrect the admin session mid-view
}

export function stopImpersonationSession() {
  const realAccess = sessionStorage.getItem(REAL_ACCESS_KEY);
  const realRefresh = sessionStorage.getItem(REAL_REFRESH_KEY);
  sessionStorage.removeItem(FLAG_KEY);
  sessionStorage.removeItem(REAL_ACCESS_KEY);
  sessionStorage.removeItem(REAL_REFRESH_KEY);
  if (realAccess) localStorage.setItem("accessToken", realAccess);
  if (realRefresh) localStorage.setItem("refreshToken", realRefresh);
}
