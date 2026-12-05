/**
 * ============================================================================
 * BANK STATEMENT IMPORT
 * ============================================================================
 *
 * Kenyan chamas that bank with Equity, KCB or Co-operative Bank don't use
 * M-Pesa, so their reconciliation sessions need statement lines loaded
 * from the bank's own CSV export rather than typed in by hand.
 *
 * The three banks publish slightly different column layouts, and layouts
 * drift between export versions, so instead of hard-coding one format
 * per bank this parser works in two stages:
 *
 *   1. Detect the header row and map columns by NAME patterns
 *      (date / description / debit / credit / amount / balance / ref).
 *   2. Fall back to POSITIONAL guessing only when names don't match.
 *
 * `bank` ('equity' | 'kcb' | 'coop' | 'auto') is accepted for callers
 * that know their source and for future bank-specific quirks, but the
 * parser is deliberately format-agnostic - it reads whatever columns
 * the file actually has.
 *
 * Direction convention matches BankReconciliation: 'inflow' = money
 * landing in the chama's account per the statement, 'outflow' = leaving.
 * ============================================================================
 */

import { parseCsv, rowsToRecords } from "../../utils/csv.js";
import AppError from "../../utils/AppError.js";
import { addLines } from "./bankReconciliation.service.js";

const MAX_IMPORT_LINES = 2000;

// ---------------------------------------------------------------------------
// Column detection
// ---------------------------------------------------------------------------

const findColumn = (headers, patterns) =>
  headers.find((h) => patterns.some((p) => p.test(h))) || null;

const COLUMN_PATTERNS = {
  date: [/^date$/, /transaction.*date/, /value.*date/, /posting.*date/, /^txn.*date/, /trade.*date/],
  description: [/description/, /narrative/, /details/, /^ particulars/, /transaction.*type.*desc/, /^memo/, /^details$/],
  debit: [/^debit/, /withdrawal/, /paid.*out/, /money.*out/, /^dr\b/, /charge/, /^debits?$/],
  credit: [/^credit/, /deposit/, /paid.*in/, /money.*in/, /^cr\b/, /^credits?$/],
  amount: [/^amount/, /transaction.*amount/, /^value$/, /^amt/],
  balance: [/balance/],
  reference: [/reference/, /^ref\b/, /transaction.*id/, /^txn.*id/, /cheque/, /^chq/, /instrument/, /rrn/, /auth.*code/],
  type: [/^type$/, /transaction.*type/, /dr.*cr/, /^dc$/],
};

// ---------------------------------------------------------------------------
// Value parsing
// ---------------------------------------------------------------------------

const parseAmount = (raw) => {
  if (raw === null || raw === undefined) return null;
  let text = String(raw).trim();
  if (!text) return null;

  let negative = false;
  // "1,234.56" thousands separators, "(1,234.56)" accounting negative,
  // trailing DR/CR markers some Kenyan exports append.
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/,/g, "").replace(/\s*(DR|CR|dr|cr)\s*$/i, (m, suffix) => {
    if (/^dr$/i.test(suffix)) negative = true;
    return "";
  });
  if (text.startsWith("-")) {
    negative = true;
    text = text.slice(1);
  }

  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
};

// Kenyan bank exports use DD/MM/YYYY (sometimes DD-MM-YYYY or with a
// time component); ISO dates pass straight through.
const parseStatementDate = (raw) => {
  const text = String(raw || "").trim();
  if (!text) return null;

  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  }

  match = text.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:[ T].*)?$/);
  if (match) {
    let [, day, month, year] = match;
    year = year.length === 2 ? `20${year}` : year;
    // Ambiguity guard: if the first number is >12 it can only be a day;
    // if the second is >12 it can only be a month. When both are <=12 we
    // take Kenyan convention day-first.
    const d = Number(day);
    const m = Number(month);
    if (d > 12 && m <= 12) {
      // already day-first, nothing to swap
    } else if (m > 12 && d <= 12) {
      [day, month] = [month, day];
    }
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
};

// ---------------------------------------------------------------------------
// Row -> statement line
// ---------------------------------------------------------------------------

const directionFor = ({ debitValue, creditValue, amountValue, typeValue }) => {
  // Separate debit/credit columns win outright.
  if (debitValue !== null && debitValue > 0) return "outflow";
  if (creditValue !== null && creditValue > 0) return "inflow";
  if (debitValue !== null || creditValue !== null) return null;

  // A transaction-type column (Credit/Debit, CR/DR, Deposit/Withdrawal).
  if (typeValue) {
    const t = typeValue.toLowerCase();
    if (/credit|deposit|inflow|\bcr\b|\bin\b/.test(t)) return "inflow";
    if (/debit|withdrawal|outflow|\bdr\b|\bout\b/.test(t)) return "outflow";
  }

  // Single signed amount: positive lands in the account, negative leaves.
  if (amountValue !== null) {
    if (amountValue > 0) return "inflow";
    if (amountValue < 0) return "outflow";
  }

  return null;
};

const amountFor = ({ debitValue, creditValue, amountValue }) => {
  if (debitValue !== null && debitValue > 0) return debitValue;
  if (creditValue !== null && creditValue > 0) return creditValue;
  if (amountValue !== null) return Math.abs(amountValue);
  return null;
};

const cell = (record, column) => (column ? record[column] ?? "" : "");

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parse raw CSV statement text into reconciliation line objects.
 * Returns { lines, skipped, errors } - `lines` are ready to hand to
 * addLines(); `skipped` counts rows that parsed but had no usable
 * amount/date; `errors` lists the first few row-level problems.
 */
export function parseStatementCsv(csvText, { bank = "auto" } = {}) {
  const { rows } = parseCsv(csvText);
  if (!rows.length) {
    throw new AppError("The statement file is empty", 400);
  }

  const { headers, records } = rowsToRecords(rows);
  if (!records.length) {
    throw new AppError("The statement file has a header but no transactions", 400);
  }

  const columns = {
    date: findColumn(headers, COLUMN_PATTERNS.date),
    description: findColumn(headers, COLUMN_PATTERNS.description),
    debit: findColumn(headers, COLUMN_PATTERNS.debit),
    credit: findColumn(headers, COLUMN_PATTERNS.credit),
    amount: findColumn(headers, COLUMN_PATTERNS.amount),
    reference: findColumn(headers, COLUMN_PATTERNS.reference),
    type: findColumn(headers, COLUMN_PATTERNS.type),
  };

  if (!columns.date) {
    throw new AppError(
      "Could not find a date column in the statement. Expected a column like 'Date', 'Transaction Date' or 'Value Date'.",
      400
    );
  }
  if (!columns.debit && !columns.credit && !columns.amount) {
    throw new AppError(
      "Could not find an amount column. Expected 'Debit'/'Credit', 'Withdrawal'/'Deposit', or a single 'Amount' column.",
      400
    );
  }

  const lines = [];
  const skipped = [];
  const errors = [];

  records.forEach((record, index) => {
    const rowNumber = record.__row || index + 2;

    const date = parseStatementDate(cell(record, columns.date));
    const debitValue = columns.debit ? parseAmount(cell(record, columns.debit)) : null;
    const creditValue = columns.credit ? parseAmount(cell(record, columns.credit)) : null;
    const amountValue = columns.amount ? parseAmount(cell(record, columns.amount)) : null;
    const typeValue = columns.type ? cell(record, columns.type) : "";

    const direction = directionFor({ debitValue, creditValue, amountValue, typeValue });
    const amount = amountFor({ debitValue, creditValue, amountValue });

    if (!date || !direction || amount === null || amount <= 0) {
      skipped.push({ row: rowNumber, reason: "missing or unreadable date/amount" });
      return;
    }

    if (lines.length >= MAX_IMPORT_LINES) {
      skipped.push({ row: rowNumber, reason: "import limit reached" });
      return;
    }

    lines.push({
      date: date.toISOString(),
      description: cell(record, columns.description) || "Bank statement item",
      amount: amount.toFixed(2),
      direction,
      external_ref: cell(record, columns.reference) || "",
    });
  });

  if (lines.length === 0) {
    throw new AppError(
      "No usable transaction rows found - check that the file is a bank statement CSV export.",
      400
    );
  }

  if (errors.length === 0 && skipped.length > 0 && skipped.length === records.length) {
    throw new AppError("Every row failed to parse - the file format is not recognised.", 400);
  }

  return { lines, skipped: skipped.length, skippedRows: skipped.slice(0, 20), bank: bank === "auto" ? "generic" : bank };
}

/**
 * Import a statement CSV into an in-progress reconciliation session.
 * Wraps parseStatementCsv + the existing addLines path so imported
 * lines go through exactly the same validation as hand-entered ones.
 */
export async function importStatement({ ownerType, ownerId, sessionId, bank = "auto", csv }) {
  if (typeof csv !== "string" || !csv.trim()) {
    throw new AppError("Statement CSV content is required", 400);
  }

  const parsed = parseStatementCsv(csv, { bank });

  const session = await addLines({
    ownerType,
    ownerId,
    sessionId,
    lines: parsed.lines
  });

  return {
    session,
    imported: parsed.lines.length,
    skipped: parsed.skipped,
    skippedRows: parsed.skippedRows,
    format: parsed.bank
  };
}

export default { parseStatementCsv, importStatement };
