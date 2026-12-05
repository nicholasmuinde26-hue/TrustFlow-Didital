import axios from "axios";
import dns from "node:dns";

/**
 * ============================================================
 * M-PESA SERVICE v2.2
 * Handles: STK Push, STK Query with retry, Callback Parsing, B2C Payouts
 * ============================================================
 */

if (process.env.NODE_ENV !== "production") {
  try { dns.setServers(["1.1.1.1", "8.8.8.8"]); }
  catch (error) { console.warn("Unable to set custom DNS servers for M-Pesa service:", error.message); }
}

const MPESA_ENVIRONMENT = (process.env.MPESA_ENVIRONMENT || "sandbox").trim().toLowerCase();
const MPESA_CONSUMER_KEY = process.env.MPESA_CONSUMER_KEY?.trim();
const MPESA_CONSUMER_SECRET = process.env.MPESA_CONSUMER_SECRET?.trim();
const MPESA_SHORTCODE = process.env.MPESA_SHORTCODE?.trim() || "174379";
// B2C payouts are sent from a B2C shortcode, which is usually not the paybill/till used for STK push.
// In the sandbox this is the 600xxx "Party A" shown under Test Credentials on the B2C simulator.
const MPESA_B2C_SHORTCODE = process.env.MPESA_B2C_SHORTCODE?.trim() || MPESA_SHORTCODE;
const MPESA_PASSKEY = process.env.MPESA_PASSKEY?.trim();
const MPESA_CALLBACK_URL = process.env.MPESA_CALLBACK_URL?.trim();
const MPESA_B2C_RESULT_URL = process.env.MPESA_B2C_RESULT_URL?.trim();
const MPESA_B2C_TIMEOUT_URL = process.env.MPESA_B2C_TIMEOUT_URL?.trim();
const MPESA_TRANSACTION_STATUS_RESULT_URL = process.env.MPESA_TRANSACTION_STATUS_RESULT_URL?.trim();
const MPESA_TRANSACTION_STATUS_TIMEOUT_URL = process.env.MPESA_TRANSACTION_STATUS_TIMEOUT_URL?.trim();
const MPESA_INITIATOR_NAME = process.env.MPESA_INITIATOR_NAME?.trim();
const MPESA_SECURITY_CREDENTIAL = process.env.MPESA_SECURITY_CREDENTIAL?.trim();
const MPESA_TIMEOUT = Number(process.env.MPESA_TIMEOUT) || 20000;
// CustomerPayBillOnline for a Paybill; CustomerBuyGoodsOnline for a Till number.
const MPESA_TRANSACTION_TYPE = process.env.MPESA_TRANSACTION_TYPE?.trim() || "CustomerPayBillOnline";
const MPESA_FORCE_MOCK = String(process.env.MPESA_FORCE_MOCK || "").toLowerCase() === "true";
const MPESA_BASE_URL = MPESA_ENVIRONMENT === "production" ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";

export function validateConfiguration({ callbackUrl, requireCallback = false } = {}) {
  const missing = [];
  if (!MPESA_CONSUMER_KEY) missing.push("MPESA_CONSUMER_KEY");
  if (!MPESA_CONSUMER_SECRET) missing.push("MPESA_CONSUMER_SECRET");
  if (!MPESA_PASSKEY) missing.push("MPESA_PASSKEY");
  if (requireCallback && !(callbackUrl || MPESA_CALLBACK_URL)) missing.push("MPESA_CALLBACK_URL (or per-payment callbackUrl)");
  if (missing.length > 0) throw new Error(`Missing M-Pesa configuration parameters: ${missing.join(", ")}`);
  return true;
}

const normalizePhoneNumber = (phoneNumber) => {
  if (!phoneNumber) throw new Error("Phone number is required");
  let phone = String(phoneNumber).trim().replace(/[\s\-()]/g, "");
  if (phone.startsWith("+254")) phone = phone.substring(1);
  if (phone.startsWith("07") || phone.startsWith("01")) phone = `254${phone.substring(1)}`;
  if (!/^254(7|1)\d{8}$/.test(phone)) throw new Error("Invalid Kenyan phone number. Expected format: 2547XXXXXXXX");
  return phone;
};

const validateAmount = (amount) => {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) throw new Error("Payment amount must be a valid number");
  if (!Number.isInteger(numericAmount)) throw new Error("M-Pesa STK Push amount must be a whole number");
  if (numericAmount <= 0) throw new Error("M-Pesa payment amount must be greater than zero");
  return numericAmount;
};

// Daraja expects Nairobi time (UTC+3, no daylight saving) whatever timezone the
// server runs in, so a UTC host and a Windows dev machine behave the same.
const generateTimestamp = () => {
  const nairobi = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return nairobi.toISOString().replace(/[-:T.Z]/g, '').substring(0, 14);
};

const generatePassword = (timestamp) => {
  if (!MPESA_SHORTCODE || !MPESA_PASSKEY) throw new Error("M-Pesa shortcode and passkey are required");
  return Buffer.from(`${MPESA_SHORTCODE}${MPESA_PASSKEY}${timestamp}`).toString("base64");
};

let cachedAccessToken = null;
let accessTokenExpiresAt = 0;
let tokenRequestPromise = null;

const TOKEN_MAX_ATTEMPTS = 3;
const TOKEN_RETRY_BASE_MS = 1000;
const TRANSIENT_NETWORK_CODES = new Set(["ECONNABORTED", "ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ENOTFOUND", "ECONNREFUSED"]);

// Daraja's OAuth endpoint (the sandbox especially) regularly answers 5xx or drops
// the connection for a moment. Those are worth retrying; a 400/401 is not.
const isTransientTokenFailure = (error) => {
  const status = Number(error?.response?.status);
  if (Number.isFinite(status) && status > 0) return status >= 500 || status === 429;
  return TRANSIENT_NETWORK_CODES.has(error?.code) || Boolean(error?.message?.includes("socket hang up"));
};

const describeProviderBody = (data) => {
  if (data === undefined || data === null || data === "") return "(empty body)";
  const text = typeof data === "string" ? data : JSON.stringify(data);
  return text.replace(/\s+/g, " ").substring(0, 300);
};

const requestAccessToken = async () => {
  const credentials = Buffer.from(`${MPESA_CONSUMER_KEY}:${MPESA_CONSUMER_SECRET}`).toString("base64");
  let lastError;
  for (let attempt = 1; attempt <= TOKEN_MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await axios.get(`${MPESA_BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
        headers: { Authorization: `Basic ${credentials}` }, timeout: MPESA_TIMEOUT,
      });
      return response;
    } catch (error) {
      lastError = error;
      // Log the real cause: the wrapped error alone hides it. Never log the credentials.
      console.error(`[M-PESA] OAuth token request failed (attempt ${attempt}/${TOKEN_MAX_ATTEMPTS})`, {
        env: MPESA_ENVIRONMENT, baseUrl: MPESA_BASE_URL,
        status: error?.response?.status ?? null, code: error?.code ?? null,
        message: error?.message, body: describeProviderBody(error?.response?.data),
      });
      if (attempt < TOKEN_MAX_ATTEMPTS && isTransientTokenFailure(error)) {
        await new Promise((resolve) => setTimeout(resolve, TOKEN_RETRY_BASE_MS * attempt));
        continue;
      }
      break;
    }
  }
  throw lastError;
};

const getAccessToken = async () => {
  validateConfiguration();
  const now = Date.now();
  if (cachedAccessToken && now < accessTokenExpiresAt - 60000) return cachedAccessToken;
  if (tokenRequestPromise) return tokenRequestPromise;

  tokenRequestPromise = (async () => {
    try {
      const response = await requestAccessToken();
      const accessToken = response.data?.access_token;
      const expiresIn = Number(response.data?.expires_in) || 3600;
      if (!accessToken) throw new Error("M-Pesa OAuth response did not contain an access token");
      cachedAccessToken = accessToken;
      accessTokenExpiresAt = Date.now() + expiresIn * 1000;
      return accessToken;
    } catch (error) {
      cachedAccessToken = null; accessTokenExpiresAt = 0;
      const mpesaError = createMpesaError(error, "Failed to obtain M-Pesa access token");
      if (isTransientTokenFailure(error)) {
        mpesaError.message = "M-Pesa is temporarily unavailable. Please try again in a minute.";
        mpesaError.statusCode = 503;
      }
      throw mpesaError;
    } finally { tokenRequestPromise = null; }
  })();
  return tokenRequestPromise;
};

const createMockStkResponse = ({ amount, phoneNumber, accountReference }) => ({
  success: true, mocked: true,
  merchantRequestId: `MOCK_MR_${Date.now()}`,
  checkoutRequestId: `MOCK_CO_${Date.now()}`,
  responseCode: "0", responseDescription: "Mock STK Push accepted",
  customerMessage: `Request accepted. Please enter M-Pesa PIN for ${amount} KES`,
  rawResponse: { mocked: true, amount, phoneNumber, accountReference },
});

/**
 * STK PUSH - Customer pays us
 */
const initiateStkPush = async ({ amount, phoneNumber, accountReference, displayReference, transactionDescription, callbackUrl, allowMock = true }) => {
  validateConfiguration({ callbackUrl, requireCallback: true });
  // Callers that move real money (platform billing) pass allowMock: false so a
  // leftover MPESA_FORCE_MOCK=true can never "pay" them without a real payment.
  if (MPESA_FORCE_MOCK && allowMock === false) {
    const mockError = new Error("M-Pesa simulation is switched on (MPESA_FORCE_MOCK=true). Turn it off to take real payments.");
    mockError.name = "MpesaProviderError"; mockError.statusCode = 503; mockError.provider = "mpesa";
    throw mockError;
  }
  const validatedAmount = validateAmount(amount);
  const normalizedPhone = normalizePhoneNumber(phoneNumber);
  if (!accountReference) throw new Error("Account reference is required");
  if (!transactionDescription) throw new Error("Transaction description is required");
  const displayRef = String(displayReference || accountReference).substring(0, 20);

  if (MPESA_FORCE_MOCK) {
    console.warn("⚠️ [M-PESA MOCK MODE] Explicitly enabled.");
    return createMockStkResponse({ amount: validatedAmount, phoneNumber: normalizedPhone, accountReference: displayRef });
  }

  try {
    const accessToken = await getAccessToken();
    const timestamp = generateTimestamp();
    const password = generatePassword(timestamp);
    const payload = {
      BusinessShortCode: MPESA_SHORTCODE, Password: password, Timestamp: timestamp,
      TransactionType: MPESA_TRANSACTION_TYPE, Amount: validatedAmount, PartyA: normalizedPhone,
      PartyB: MPESA_SHORTCODE, PhoneNumber: normalizedPhone, CallBackURL: callbackUrl || MPESA_CALLBACK_URL,
      AccountReference: displayRef, TransactionDesc: String(transactionDescription).substring(0, 100),
    };
    
    console.log(`[M-PESA] STK Push: ${validatedAmount} KES to ${normalizedPhone}, Ref: ${displayRef}`);
    
    const response = await axios.post(`${MPESA_BASE_URL}/mpesa/stkpush/v1/processrequest`, payload, {
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, timeout: MPESA_TIMEOUT,
    });
    const data = response.data || {};
    if (data.ResponseCode !== undefined && String(data.ResponseCode) !== "0") {
      throw createMpesaError({ response: { status: response.status || 502, data } }, "M-Pesa STK Push was rejected");
    }
    if (!data.CheckoutRequestID) throw new Error("M-Pesa STK Push response did not contain CheckoutRequestID");
    
    return {
      success: true, mocked: false, merchantRequestId: data.MerchantRequestID || null,
      checkoutRequestId: data.CheckoutRequestID || null, responseCode: data.ResponseCode || null,
      responseDescription: data.ResponseDescription || null, customerMessage: data.CustomerMessage || null, rawResponse: data,
    };
  } catch (error) { throw createMpesaError(error, "Failed to initiate M-Pesa STK Push"); }
};

/**
 * STK QUERY - Check status with retry for socket hang up + 429
 */
const queryStkPush = async ({ checkoutRequestId }, retries = 2) => {
  validateConfiguration();
  if (!checkoutRequestId) throw new Error("CheckoutRequestID is required");
  if (String(checkoutRequestId).startsWith("MOCK_CO_")) {
    return { success: true, mocked: true, responseCode: "0", resultCode: 0, checkoutRequestId, rawResponse: { mocked: true } };
  }
  try {
    const accessToken = await getAccessToken();
    const timestamp = generateTimestamp();
    const password = generatePassword(timestamp);
    const payload = { BusinessShortCode: MPESA_SHORTCODE, Password: password, Timestamp: timestamp, CheckoutRequestID: checkoutRequestId };
    const response = await axios.post(`${MPESA_BASE_URL}/mpesa/stkpushquery/v1/query`, payload, {
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, 
      timeout: MPESA_TIMEOUT,
    });
    const data = response.data || {};
    const resultCode = data.ResultCode !== undefined && data.ResultCode !== null ? Number(data.ResultCode) : null;
    return {
      success: true, mocked: false, responseCode: data.ResponseCode || null, responseDescription: data.ResponseDescription || null,
      merchantRequestId: data.MerchantRequestID || null, checkoutRequestId: data.CheckoutRequestID || checkoutRequestId,
      resultCode: Number.isNaN(resultCode) ? null : resultCode, resultDescription: data.ResultDesc || null, rawResponse: data,
    };
  } catch (error) {
    const normalizedError = createMpesaError(error, "Failed to query M-Pesa STK Push");
    const isRetryable = 
      normalizedError.message.includes('socket hang up') || 
      normalizedError.message.includes('ETIMEDOUT') ||
      normalizedError.statusCode === 429;
      
    if (isRetryable && retries > 0) {
      const delay = (3 - retries) * 2000;
      console.warn(`[M-PESA] Retrying STK query for ${checkoutRequestId} in ${delay}ms. Retries left: ${retries}`);
      await new Promise(r => setTimeout(r, delay));
      return queryStkPush({ checkoutRequestId }, retries - 1);
    }

    console.error("❌ M-Pesa STK QUERY FAILED", { checkoutRequestId, status: normalizedError.statusCode, message: normalizedError.message });
    throw normalizedError;
  }
};

/**
 * B2C PAYOUT - We pay customer. For MGR payouts
 */
const initiateB2cPayment = async ({ amount, phoneNumber, remarks, occasion, commandId = 'BusinessPayment' }) => {
  validateConfiguration();
  const validatedAmount = validateAmount(amount);
  const normalizedPhone = normalizePhoneNumber(phoneNumber);

  if (!MPESA_INITIATOR_NAME || !MPESA_SECURITY_CREDENTIAL) {
    throw new Error("M-Pesa B2C initiator name and security credential required");
  }
  if (!MPESA_B2C_RESULT_URL || !MPESA_B2C_TIMEOUT_URL) {
    throw new Error("M-Pesa B2C result and timeout URLs required");
  }

  try {
    const accessToken = await getAccessToken();
    const payload = {
      InitiatorName: MPESA_INITIATOR_NAME,
      SecurityCredential: MPESA_SECURITY_CREDENTIAL,
      CommandID: commandId,
      Amount: validatedAmount,
      PartyA: MPESA_B2C_SHORTCODE,
      PartyB: normalizedPhone,
      Remarks: String(remarks || 'Chama Payout').substring(0, 100),
      QueueTimeOutURL: MPESA_B2C_TIMEOUT_URL,
      ResultURL: MPESA_B2C_RESULT_URL,
      Occasion: String(occasion || '').substring(0, 100)
    };

    // Safe diagnostics: never prints the credential itself, only whether it looks right.
    console.log("[M-Pesa B2C] sending", {
      baseUrl: MPESA_BASE_URL,
      partyA: payload.PartyA,
      partyB: payload.PartyB,
      initiator: payload.InitiatorName,
      commandId: payload.CommandID,
      credentialLength: String(MPESA_SECURITY_CREDENTIAL || "").length, // a real one is 344 characters
      resultUrl: payload.ResultURL,
    });
    const response = await axios.post(`${MPESA_BASE_URL}/mpesa/b2c/v1/paymentrequest`, payload, {
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      timeout: MPESA_TIMEOUT,
    });

    const data = response.data || {};
    console.log("[M-Pesa B2C] Safaricom accepted request:", data);
    if (data.ResponseCode !== '0') {
      throw createMpesaError({ response: { status: 400, data } }, "M-Pesa B2C was rejected");
    }

    return {
      success: true,
      originatorConversationId: data.OriginatorConversationID,
      conversationId: data.ConversationID,
      responseCode: data.ResponseCode,
      responseDescription: data.ResponseDescription,
      rawResponse: data
    };
  } catch (error) {
    throw createMpesaError(error, "Failed to initiate M-Pesa B2C payment");
  }
};

/**
 * TRANSACTION STATUS QUERY - secondary reconciliation mechanism for when a
 * B2C (or other) result callback never arrives. Safaricom docs: "can be
 * used as a secondary reconciliation mechanism when Callbacks are not
 * received." Also asynchronous — the actual status is delivered later to
 * `resultURL`, this call just gets an acknowledgement that the query was
 * queued. Pass ONE of transactionId (M-Pesa receipt number) or
 * originatorConversationId (the OriginatorConversationID returned when the
 * original transaction was submitted) — for loan B2C disbursements we
 * generally only have the latter, since we never captured a receipt number
 * before the original result callback went missing.
 */
const queryTransactionStatus = async ({ transactionId, originatorConversationId, remarks, occasion, resultURL, timeoutURL }) => {
  validateConfiguration();

  if (!MPESA_INITIATOR_NAME || !MPESA_SECURITY_CREDENTIAL) {
    throw new Error("M-Pesa initiator name and security credential required");
  }
  if (!transactionId && !originatorConversationId) {
    throw new Error("Either transactionId or originatorConversationId is required to query transaction status");
  }
  const resolvedResultURL = resultURL || MPESA_TRANSACTION_STATUS_RESULT_URL;
  const resolvedTimeoutURL = timeoutURL || MPESA_TRANSACTION_STATUS_TIMEOUT_URL;
  if (!resolvedResultURL || !resolvedTimeoutURL) {
    throw new Error("M-Pesa transaction status result and timeout URLs required");
  }

  try {
    const accessToken = await getAccessToken();
    const payload = {
      Initiator: MPESA_INITIATOR_NAME,
      SecurityCredential: MPESA_SECURITY_CREDENTIAL,
      CommandID: "TransactionStatusQuery",
      TransactionID: transactionId || "",
      OriginalConversationID: originatorConversationId || "",
      PartyA: MPESA_SHORTCODE,
      IdentifierType: "4",
      ResultURL: resolvedResultURL,
      QueueTimeOutURL: resolvedTimeoutURL,
      Remarks: String(remarks || "Reconciliation").substring(0, 100),
      Occasion: String(occasion || "").substring(0, 100),
    };

    const response = await axios.post(`${MPESA_BASE_URL}/mpesa/transactionstatus/v1/query`, payload, {
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      timeout: MPESA_TIMEOUT,
    });

    const data = response.data || {};
    if (data.ResponseCode !== '0') {
      throw createMpesaError({ response: { status: 400, data } }, "M-Pesa transaction status query was rejected");
    }

    return {
      success: true,
      originatorConversationId: data.OriginatorConversationID,
      conversationId: data.ConversationID,
      responseCode: data.ResponseCode,
      responseDescription: data.ResponseDescription,
      rawResponse: data,
    };
  } catch (error) {
    throw createMpesaError(error, "Failed to query M-Pesa transaction status");
  }
};

/**
 * REGISTER C2B URLs - one-time setup per Paybill shortcode/environment.
 * Tells Safaricom where to send ValidationURL + ConfirmationURL calls for
 * unprompted Paybill payments. Safe to re-run; Safaricom just overwrites
 * whatever was previously registered for this shortcode.
 */
const registerC2bUrls = async ({ validationURL, confirmationURL, responseType = 'Completed' } = {}) => {
  validateConfiguration();
  if (!validationURL) throw new Error('validationURL is required');
  if (!confirmationURL) throw new Error('confirmationURL is required');

  try {
    const accessToken = await getAccessToken();
    const payload = {
      ShortCode: MPESA_SHORTCODE,
      ResponseType: responseType, // 'Completed' or 'Cancelled' - what to do if ValidationURL is unreachable
      ConfirmationURL: confirmationURL,
      ValidationURL: validationURL,
    };
    const response = await axios.post(`${MPESA_BASE_URL}/mpesa/c2b/v1/registerurl`, payload, {
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, timeout: MPESA_TIMEOUT,
    });
    return { success: true, rawResponse: response.data };
  } catch (error) { throw createMpesaError(error, "Failed to register M-Pesa C2B URLs"); }
};

/**
 * PARSE CALLBACK - Never throws
 */
const parseStkCallback = (callbackBody) => {
  try {
    const stkCallback = callbackBody?.Body?.stkCallback;
    if (stkCallback) {
      const metadataItems = stkCallback.CallbackMetadata?.Item || [];
      const metadata = {};
      for (const item of metadataItems) { 
        if (item?.Name && item?.Value !== undefined) metadata[item.Name] = item.Value; 
      }
      const resultCode = Number(stkCallback.ResultCode);
      return {
        merchantRequestId: stkCallback.MerchantRequestID || null, 
        checkoutRequestId: stkCallback.CheckoutRequestID || null,
        resultCode: Number.isNaN(resultCode) ? null : resultCode, 
        resultDescription: stkCallback.ResultDesc || null,
        success: resultCode === 0, 
        amount: metadata.Amount ? Number(metadata.Amount) : null, 
        mpesaReceiptNumber: metadata.MpesaReceiptNumber ?? null,
        transactionDate: metadata.TransactionDate ?? null,
        phoneNumber: metadata.PhoneNumber ? normalizePhoneNumber(String(metadata.PhoneNumber)) : null,
        rawCallback: callbackBody,
      };
    }

    if (callbackBody?.checkoutRequestId) {
      return {
        merchantRequestId: null,
        checkoutRequestId: callbackBody.checkoutRequestId,
        resultCode: null,
        resultDescription: 'Reconciliation query',
        success: false,
        amount: null,
        mpesaReceiptNumber: null,
        transactionDate: null,
        phoneNumber: null,
        rawCallback: callbackBody,
      };
    }

    return {
      merchantRequestId: null,
      checkoutRequestId: 'unknown',
      resultCode: 1,
      resultDescription: 'Invalid M-Pesa callback payload structure',
      success: false,
      amount: null,
      mpesaReceiptNumber: null,
      transactionDate: null,
      phoneNumber: null,
      rawCallback: callbackBody,
    };

  } catch (error) {
    console.error('parseStkCallback crashed:', error, callbackBody);
    return {
      merchantRequestId: null,
      checkoutRequestId: 'unknown',
      resultCode: 1,
      resultDescription: `Parser error: ${error.message}`,
      success: false,
      amount: null,
      mpesaReceiptNumber: null,
      transactionDate: null,
      phoneNumber: null,
      rawCallback: callbackBody,
    };
  }
};

const mapResultCode = (resultCode) => {
  const code = Number(resultCode);
  if (code === 0) return { status: "success", paymentStatus: "completed", retryable: false };
  switch (code) {
    case 1: return { status: "failed", paymentStatus: "failed", retryable: false, reason: "Insufficient balance" };
    case 1032: return { status: "cancelled", paymentStatus: "cancelled", retryable: true, reason: "Transaction cancelled by user" };
    case 1037: return { status: "timeout", paymentStatus: "failed", retryable: true, reason: "Transaction timed out" };
    default: return { status: "failed", paymentStatus: "failed", retryable: false, reason: "M-Pesa transaction failed" };
  }
};

const createMpesaError = (error, defaultMessage) => {
  if (error?.code === 'ECONNABORTED') {
    const mpesaError = new Error('M-Pesa request timed out');
    mpesaError.name = "MpesaProviderError"; mpesaError.statusCode = 504; mpesaError.provider = "mpesa";
    return mpesaError;
  }
  if (error?.code === 'ECONNRESET' || error?.message?.includes('socket hang up')) {
    const mpesaError = new Error('socket hang up');
    mpesaError.name = "MpesaProviderError"; mpesaError.statusCode = 502; mpesaError.provider = "mpesa";
    return mpesaError;
  }
  if (error?.response) {
    const providerData = error.response.data;
    const providerMessage = providerData?.errorMessage || providerData?.ResponseDescription || providerData?.ResultDesc || providerData?.message || null;
    const statusCode = Number(error.response.status) || 502;
    let message = providerMessage || defaultMessage;
    if (statusCode === 429) message = "M-Pesa API rate limit reached. Please wait before retrying.";
    if (statusCode === 401) message = "M-Pesa authentication failed. Check consumer credentials.";
    const mpesaError = new Error(message);
    mpesaError.name = "MpesaProviderError"; mpesaError.statusCode = statusCode; mpesaError.provider = "mpesa"; mpesaError.providerResponse = providerData;
    return mpesaError;
  }
  const mpesaError = new Error(error?.message || defaultMessage);
  mpesaError.name = "MpesaProviderError"; mpesaError.statusCode = error?.statusCode || 502; mpesaError.provider = "mpesa";
  return mpesaError;
};

// ======================================================================
// PULL TRANSACTIONS — statement pull for ledger reconciliation
// ======================================================================
//
// Daraja's Pull Transactions API asks Safaricom to send the shortcode's
// transaction statement to a result URL we control. It is asynchronous:
// this call only queues the pull; the statement arrives later at the URL
// registered via registerPullTransactions(). Used by the daily ledger
// reconciliation job to compare M-Pesa's own books against ours.
// ======================================================================

const MPESA_PULL_RESULT_URL = process.env.MPESA_PULL_RESULT_URL?.trim();

const registerPullTransactions = async ({
  shortCode = MPESA_SHORTCODE,
  responseType = '0',
  nominatedNumberA = null,
  calledNumberB = null,
} = {}) => {
  validateConfiguration();
  try {
    const accessToken = await getAccessToken();
    const payload = {
      ShortCode: shortCode,
      ResponseType: responseType,
      ...(nominatedNumberA ? { NominatedNumberA: nominatedNumberA } : {}),
      ...(calledNumberB ? { CalledNumberB: calledNumberB } : {}),
    };
    const response = await axios.post(`${MPESA_BASE_URL}/pulltransactions/v1/register`, payload, {
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      timeout: MPESA_TIMEOUT,
    });
    return { success: true, rawResponse: response.data };
  } catch (error) {
    throw createMpesaError(error, "Failed to register M-Pesa pull transactions");
  }
};

const pullTransactions = async ({ startDate, endDate, remarks = 'Ledger reconciliation', partyA = null, resultURL = null } = {}) => {
  validateConfiguration();
  const resolvedResultURL = resultURL || MPESA_PULL_RESULT_URL;
  if (!resolvedResultURL) {
    throw new Error("MPESA_PULL_RESULT_URL is required — the statement is delivered there asynchronously");
  }
  if (!startDate || !endDate) throw new Error("startDate and endDate (YYYYMMDDHHmmss) are required");

  try {
    const accessToken = await getAccessToken();
    const payload = {
      ShortCode: MPESA_SHORTCODE,
      CommandID: 'PullTransactions',
      PartyA: partyA || MPESA_SHORTCODE,
      IdentifierType: '1',
      Remarks: String(remarks).substring(0, 100),
      StartDate: startDate,
      EndDate: endDate,
      // Pull Transactions delivers the statement to the ResultURL that was
      // registered for this shortcode; RequestType '1' = full statement.
      RequestType: '1',
      ResultURL: resolvedResultURL,
    };
    const response = await axios.post(`${MPESA_BASE_URL}/pulltransactions/v1/query`, payload, {
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      timeout: MPESA_TIMEOUT,
    });
    const data = response.data || {};
    if (data.ResponseCode !== undefined && String(data.ResponseCode) !== '0') {
      throw createMpesaError({ response: { status: 400, data } }, "M-Pesa pull transactions query was rejected");
    }
    return { success: true, rawResponse: data };
  } catch (error) {
    throw createMpesaError(error, "Failed to pull M-Pesa transactions");
  }
};

// ======================================================================
// RATIBA — standing orders for recurring contributions
// ======================================================================
//
// Daraja's Ratiba (standing order) API lets a member authorize recurring
// C2B debits — the natural fit for fixed monthly chama contributions.
// These wrappers expose register/cancel; wiring a contribution plan to a
// standing order is a product decision layered on top.
// ======================================================================

const ratibaRequest = async (method, path, payload = {}) => {
  validateConfiguration();
  if (!MPESA_INITIATOR_NAME || !MPESA_SECURITY_CREDENTIAL) {
    throw new Error("M-Pesa initiator name and security credential required for Ratiba");
  }
  try {
    const accessToken = await getAccessToken();
    const body = {
      ShortCode: MPESA_SHORTCODE,
      ...payload,
    };
    const response = await axios({
      method,
      url: `${MPESA_BASE_URL}${path}`,
      data: body,
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      timeout: MPESA_TIMEOUT,
    });
    const data = response.data || {};
    if (data.ResponseCode !== undefined && String(data.ResponseCode) !== '0') {
      throw createMpesaError({ response: { status: 400, data } }, `M-Pesa Ratiba ${method} ${path} was rejected`);
    }
    return { success: true, rawResponse: data };
  } catch (error) {
    throw createMpesaError(error, `Failed M-Pesa Ratiba ${method} ${path}`);
  }
};

// Register a standing order: subscriber MSISDN authorizes recurring
// debits of `amount` every `frequency` (e.g. monthly) to the shortcode.
const registerStandingOrder = async ({
  subscriberMsisdn,
  amount,
  frequency = 'Monthly',
  startDate,
  endDate = null,
  accountReference = 'Chama contribution',
  transactionType = MPESA_TRANSACTION_TYPE,
  remarks = 'Recurring chama contribution',
}) => {
  const validatedAmount = validateAmount(amount);
  const normalizedPhone = normalizePhoneNumber(subscriberMsisdn);
  return ratibaRequest('post', '/ratiba/v1/standingorders', {
    InitiatorName: MPESA_INITIATOR_NAME,
    SecurityCredential: MPESA_SECURITY_CREDENTIAL,
    CommandID: 'StandingOrderRegistration',
    SubscriberID: normalizedPhone,
    Amount: validatedAmount,
    Frequency: frequency,
    StartDate: startDate,
    ...(endDate ? { EndDate: endDate } : {}),
    AccountReference: String(accountReference).substring(0, 20),
    TransactionType: transactionType,
    Remarks: String(remarks).substring(0, 100),
  });
};

// Cancel a standing order previously registered for a subscriber.
const cancelStandingOrder = async ({ subscriberMsisdn, standingOrderId = null, remarks = 'Cancel recurring contribution' }) => {
  const normalizedPhone = normalizePhoneNumber(subscriberMsisdn);
  return ratibaRequest('post', '/ratiba/v1/standingorders/cancel', {
    InitiatorName: MPESA_INITIATOR_NAME,
    SecurityCredential: MPESA_SECURITY_CREDENTIAL,
    CommandID: 'StandingOrderCancellation',
    SubscriberID: normalizedPhone,
    ...(standingOrderId ? { StandingOrderID: standingOrderId } : {}),
    Remarks: String(remarks).substring(0, 100),
  });
};

export default {
  getAccessToken, 
  initiateStkPush, 
  queryStkPush, 
  parseStkCallback, 
  mapResultCode, 
  normalizePhoneNumber, 
  validateAmount,
  initiateB2cPayment,
  queryTransactionStatus,
  registerC2bUrls,
  registerPullTransactions,
  pullTransactions,
  registerStandingOrder,
  cancelStandingOrder,
};
