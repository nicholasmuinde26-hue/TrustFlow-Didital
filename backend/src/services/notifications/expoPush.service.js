// ========================================
// EXPO PUSH SERVICE
// ========================================
//
// Sends push notifications through Expo's push API
// (https://exp.host/--/api/v2/push/send). No SDK required —
// plain HTTPS POST with JSON tickets.
// ========================================

import DeviceToken from '../../models/DeviceToken.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_ACCESS_TOKEN = process.env.EXPO_ACCESS_TOKEN || null;

/**
 * Send one push message to an Expo push token.
 * Returns { ok, ticket } — ticket.status may be 'ok' or 'error'.
 */
export async function sendExpoPush({ to, title, body, data = {}, sound = 'default', categoryId = null }) {
  const message = {
    to,
    title,
    body,
    data,
    sound,
    priority: 'high',
    channelId: 'default',
    ...(categoryId ? { categoryId } : {})
  };

  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${EXPO_ACCESS_TOKEN}`;

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(message)
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Expo push HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  const payload = await response.json();
  return payload?.data || payload;
}

/**
 * Send to every registered device for a user.
 * Returns { sent, failed, invalidTokens } — invalid tokens are deleted.
 */
export async function sendPushToUser(userId, { title, body, data = {}, categoryId = null }) {
  const tokens = await DeviceToken.find({ user_id: userId }).select('token').lean();
  if (tokens.length === 0) return { sent: 0, failed: 0, invalidTokens: [] };

  const invalidTokens = [];
  let sent = 0;
  let failed = 0;

  // Expo accepts batches of up to 100; send them in one request each.
  const messages = tokens.map((t) => ({
    to: t.token,
    title,
    body,
    data,
    sound: 'default',
    priority: 'high',
    channelId: 'default',
    ...(categoryId ? { categoryId } : {})
  }));

  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${EXPO_ACCESS_TOKEN}`;

  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages)
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Expo push HTTP ${response.status}: ${text.slice(0, 200)}`);
    }

    const payload = await response.json();
    const tickets = Array.isArray(payload?.data) ? payload.data : [payload?.data];

    tickets.forEach((ticket, index) => {
      const token = tokens[index]?.token;
      if (ticket?.status === 'ok') {
        sent += 1;
      } else {
        failed += 1;
        const code = ticket?.details?.error || ticket?.message || '';
        if (code === 'DeviceNotRegistered' && token) invalidTokens.push(token);
      }
    });
  } catch (error) {
    console.error('Expo push batch error:', error.message);
    failed = tokens.length;
  }

  if (invalidTokens.length > 0) {
    await DeviceToken.deleteMany({ token: { $in: invalidTokens } }).catch(() => {});
  }

  return { sent, failed, invalidTokens };
}
