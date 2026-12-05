import authApi from "../api/auth.api";

// Helper to store tokens
const setAuthTokens = (accessToken, refreshToken) => {
  if (accessToken) {
    localStorage.setItem("accessToken", accessToken);
  }
  if (refreshToken) {
    localStorage.setItem("refreshToken", refreshToken);
  }
};

// Helper to clear stored tokens
const clearAuthTokens = () => {
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
};

// Stable per-browser device id for the verification ladder (L1 trusted
// device). Random UUID persisted in localStorage — opaque to the server,
// which only uses it to count bound devices.
const getWebDeviceId = () => {
  try {
    let id = localStorage.getItem("vc_device_id");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("vc_device_id", id);
    }
    return id;
  } catch {
    return undefined;
  }
};

const authService = {
  // Step 1: Login with Phone & Password (Triggers SMS OTP)
  async login(credentials) {
    const { data } = await authApi.login(credentials);
    return data.data || data;
  },

  // Step 1: Register Account (Triggers SMS OTP)
  async register(payload) {
    const { data } = await authApi.register(payload);
    return data.data || data;
  },

  // Step 2: Finalize Auth by Verifying 6-Digit OTP (Saves Tokens & Returns User)
  async verifyOtp(payload) {
    const { data } = await authApi.verifyOtp({
      ...payload,
      deviceId: payload.deviceId || getWebDeviceId(),
      devicePlatform: payload.devicePlatform || "web",
    });
    const result = data.data || data;

    if (result?.accessToken) {
      setAuthTokens(result.accessToken, result.refreshToken);
    }

    return result;
  },

  async redeemHandoff(code) {
    const { data } = await authApi.redeemHandoff(code);
    const result = data.data || data;
    if (result?.accessToken) setAuthTokens(result.accessToken, result.refreshToken);
    return result;
  },

  // Standalone or Resend OTP
  async sendOtp(payload) {
    const { data } = await authApi.sendOtp(payload);
    return data.data || data;
  },

  // Which channels (sms/email/whatsapp) can this phone number receive an OTP on
  async getOtpChannels(phone) {
    const { data } = await authApi.getOtpChannels(phone);
    return data.data || data;
  },

  // Rotate Access Token using Refresh Token
  async refresh(refreshToken) {
    const { data } = await authApi.refresh(refreshToken);
    const result = data.data || data;

    if (result?.accessToken) {
      setAuthTokens(result.accessToken, result.refreshToken);
    }

    return result;
  },

  // Fetch current authenticated user
  async me() {
    const { data } = await authApi.me();
    return data.data || data;
  },

  async updateProfile(payload) {
    const { data } = await authApi.updateProfile(payload);
    const result = data.data || data;
    return result.user || result;
  },

  // Phone-first sign-up step 2: name + birth year + intent
  async completeProfile(payload) {
    const { data } = await authApi.completeProfile(payload);
    return data.data || data;
  },

  // Client-side token clearing
  async logout() {
    clearAuthTokens();
    return Promise.resolve();
  },
};

export default authService;