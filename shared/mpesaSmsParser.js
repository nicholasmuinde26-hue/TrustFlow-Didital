/**
 * M-Pesa (Safaricom) SMS confirmation parser — shared by backend, web and
 * mobile so all three interpret the same message identically.
 *
 * Input:  raw SMS body text (the FULL message, not a fragment).
 * Output: ParsedMpesa | null — null means "couldn't read this", and callers
 *         should surface a manual-entry fallback rather than guessing.
 *
 *   {
 *     code:         'QGH7X2K9' | null,  // transaction code when present
 *     direction:    'sent' | 'received' | 'paid' | 'withdrawn' | 'airtime',
 *     amount:       500.00,
 *     counterparty: '254712345678' | 'KPLC PREPAID' | null,
 *     date:         '2026-12-01',       // ISO yyyy-mm-dd when parseable
 *     time:         '14:30',            // HH:mm 24h when parseable
 *     balance:      12345.00 | null,    // new M-PESA balance after txn
 *   }
 *
 * Deliberately conservative: Safaricom message formats vary by release, so
 * patterns are regex-tolerant and ordered most-specific first. Anything
 * ambiguous returns null rather than a wrong guess.
 */

const KES = '(?:Ksh|KES|Kshs|KES\\.)?\\s*';
const NUM = '(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)';
const PHONE = '(\\+?254\\d{9}|0?7\\d{8}|01\\d{8})';
const NAME = "([A-Za-z][A-Za-z0-9 .&'()-]{0,60}?)";

const DATE_TIME = /on\s+(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})(?:\s+at\s+|\s+)(\d{1,2}:\d{2})\s*(AM|PM)?/i;
const MONTH_NAME_DATE = /on\s+(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\s+(\d{1,2}:\d{2})\s*(AM|PM)?/i;
const BALANCE = /(?:New\s+M-?PESA\s+balance\s+is|balance\s+is|new\s+balance)\s+(?:Ksh|KES\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i;
const CODE = /\b([A-Z0-9]{8})\s+Confirm/i;

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const num = (s) => {
  const n = Number(String(s ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

function parseDateTime(text) {
  let m = DATE_TIME.exec(text);
  if (m) {
    const [, datePart, timePart, meridiem] = m;
    const parts = datePart.split(/[/-]/).map(Number);
    // Safaricom writes d/m/yy.
    let [day, month, year] = parts.length === 3 ? [parts[0], parts[1], parts[2]] : [null, null, null];
    if (month > 12 && day <= 12) [day, month] = [month, day]; // m/d -> d/m safety
    if (year < 100) year += 2000;
    const [hhRaw, mm] = timePart.split(':').map(Number);
    let hh = hhRaw;
    if (meridiem) {
      const pm = meridiem.toUpperCase() === 'PM';
      if (pm && hh < 12) hh += 12;
      if (!pm && hh === 12) hh = 0;
    }
    return {
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      time: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    };
  }
  m = MONTH_NAME_DATE.exec(text);
  if (m) {
    const [, day, mon, year, timePart, meridiem] = m;
    const monthIdx = MONTHS[mon.slice(0, 3).toLowerCase()];
    if (monthIdx === undefined) return {};
    const [hhRaw, mm] = timePart.split(':').map(Number);
    let hh = hhRaw;
    if (meridiem) {
      const pm = meridiem.toUpperCase() === 'PM';
      if (pm && hh < 12) hh += 12;
      if (!pm && hh === 12) hh = 0;
    }
    return {
      date: `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(Number(day)).padStart(2, '0')}`,
      time: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    };
  }
  return {};
}

const clean = (raw) => {
  if (!raw) return null;
  const s = String(raw).replace(/\s+/g, ' ').trim().replace(/[.,;:!?]+$/, '');
  return s || null;
};

const base = (body) => {
  const codeMatch = CODE.exec(body);
  const { date, time } = parseDateTime(body);
  const balMatch = BALANCE.exec(body);
  return {
    code: codeMatch ? codeMatch[1] : null,
    direction: null,
    amount: null,
    counterparty: null,
    date: date || null,
    time: time || null,
    balance: balMatch ? num(balMatch[1]) : null,
  };
};

/**
 * Parse one M-Pesa SMS body.
 * @param {string} text raw SMS text
 * @returns {object|null} ParsedMpesa or null when unreadable
 */
export function parseMpesaSms(text) {
  if (!text || typeof text !== 'string') return null;
  const body = text.trim();
  if (body.length < 10 || !/Ksh|KES|Kshs/i.test(body)) return null;

  // ── 1. Received money ──────────────────────────────────────────────
  // "…received Ksh1,000.00 from 2547… on 12/1/26 at 10:00 AM…"
  let m = new RegExp(`received\\s+${KES}${NUM}\\s+from\\s+(.+?)(?:\\s+on\\s+|\\.|$)`, 'i').exec(body);
  if (m) {
    const r = base(body);
    r.direction = 'received';
    r.amount = num(m[1]);
    r.counterparty = clean(m[2]);
    return r.amount !== null ? r : null;
  }

  // ── 2. Sent money (P2P) ─────────────────────────────────────────────
  // "…Ksh500.00 sent to JOHN DOE 2547… on …" — amount may precede "sent to".
  m = new RegExp(`${NUM}\\s+sent to\\s+(.+?)(?:\\s+on\\s+|\\.|$)`, 'i').exec(body)
    || new RegExp(`sent\\s+${KES}${NUM}\\s+to\\s+(.+?)(?:\\s+on\\s+|\\.|$)`, 'i').exec(body);
  if (m && /sent to/i.test(body)) {
    const amtM = new RegExp(`${NUM}\\s+sent to|sent\\s+${KES}${NUM}`, 'i').exec(body);
    const r = base(body);
    r.direction = 'sent';
    r.amount = num(amtM?.[1] || m[1]);
    r.counterparty = clean(m[2]);
    return r.amount !== null ? r : null;
  }

  // ── 3. Pay bill / Buy goods ────────────────────────────────────────
  // "…paid Ksh200.00 to KPLC PREPAID on …" or "Ksh200 paid to <biz>"
  m = new RegExp(`paid\\s+${KES}${NUM}\\s+to\\s+(.+?)(?:\\s+on\\s+|\\.|$)`, 'i').exec(body)
    || new RegExp(`${NUM}\\s+paid to\\s+(.+?)(?:\\s+on\\s+|\\.|$)`, 'i').exec(body);
  if (m) {
    const amtM = new RegExp(`paid\\s+${KES}${NUM}|${NUM}\\s+paid to`, 'i').exec(body);
    const r = base(body);
    r.direction = 'paid';
    r.amount = num(amtM?.[1] || m[1]);
    r.counterparty = clean(m[2]);
    return r.amount !== null ? r : null;
  }

  // ── 4. Withdrawal from agent / till ────────────────────────────────
  if (/withdrawn|withdraw\s+from/i.test(body)) {
    const amtM = new RegExp(`${NUM}\\s+withdrawn`, 'i').exec(body);
    const who = /withdrawn\s+from\s+(.+?)(?:\s+on\s+|\.|$)/i.exec(body)?.[1]
      || /from\s+(.+?)\s+(?:on|at)\s+/i.exec(body)?.[1];
    const r = base(body);
    r.direction = 'withdrawn';
    r.amount = amtM ? num(amtM[1]) : null;
    r.counterparty = clean(who);
    if (r.amount !== null) return r;
  }

  // ── 5. Airtime purchase ────────────────────────────────────────────
  if (/air\s?time/i.test(body)) {
    const amtM = new RegExp(`${KES}${NUM}[^.]*air\\s?time|air\\s?time[^.]*${KES}${NUM}`, 'i').exec(body)
      || new RegExp(`${KES}${NUM}`, 'i').exec(body);
    const toM = new RegExp(`for\\s+(${PHONE})|to\\s+(${PHONE})|for\\s+${NAME}\\s+on`, 'i').exec(body);
    const r = base(body);
    r.direction = 'airtime';
    r.amount = amtM ? num(amtM[1] || amtM[2]) : null;
    r.counterparty = clean(toM?.[1] || toM?.[2] || toM?.[3]);
    if (r.amount !== null) return r;
  }

  return null;
}

/** Map a parsed direction to a PersonalEntry entryType for imports. */
export function directionToEntryType(direction) {
  return direction === 'received' ? 'income' : 'expense';
}

export default { parseMpesaSms, directionToEntryType };
