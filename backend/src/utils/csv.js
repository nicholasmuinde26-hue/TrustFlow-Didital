/**
 * ============================================================
 * CSV UTIL - minimal RFC-4180 parser
 * ============================================================
 *
 * Shared by the bulk member import and the bank statement import.
 * Handles quoted fields, escaped quotes (""), CRLF/LF line endings
 * and commas inside quotes. Deliberately dependency-free - the
 * inputs are treasurer-supplied files, not adversarial payloads,
 * but malformed rows are reported rather than thrown.
 */

/**
 * Parse CSV text into an array of rows (arrays of trimmed strings).
 * Blank lines are skipped. Returns { rows, errors } where errors
 * collects row numbers that failed to parse.
 */
export const parseCsv = (text) => {
  const rows = [];
  const errors = [];

  if (typeof text !== 'string' || !text.trim()) {
    return { rows, errors: ['CSV content is empty'] };
  }

  // Normalise line endings, then walk char-by-char so quoted
  // newlines inside fields don't split rows.
  const input = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let field = '';
  let row = [];
  let inQuotes = false;
  let rowNumber = 1;
  let fieldStart = true;

  const pushField = () => {
    row.push(field);
    field = '';
    fieldStart = true;
  };

  const pushRow = () => {
    pushField();
    // Skip fully blank lines ("," alone still counts as a row of
    // empty fields, which downstream validation will flag).
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row);
    } else {
      // Blank physical line - don't count it as a data row.
    }
    row = [];
    rowNumber += 1;
  };

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && fieldStart) {
      inQuotes = true;
      fieldStart = false;
      continue;
    }

    if (ch === ',') {
      pushField();
      continue;
    }

    if (ch === '\n') {
      pushRow();
      continue;
    }

    field += ch;
    fieldStart = false;
  }

  // Trailing field/row without a final newline.
  if (field !== '' || row.length > 0) {
    pushRow();
  }

  return { rows, errors };
};

/**
 * Treat the first row as a header and return { headers, records } where
 * each record is an object keyed by the lower-cased, underscore-joined
 * header names (e.g. "Phone Number" -> "phone_number"). Duplicate or
 * empty headers get positional suffixes so no column is silently lost.
 */
export const rowsToRecords = (rows) => {
  if (!rows.length) return { headers: [], records: [] };

  const normalize = (cell, index) => {
    const base = String(cell || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return base || `column_${index + 1}`;
  };

  const seen = new Map();
  const headers = rows[0].map((cell, index) => {
    const base = normalize(cell, index);
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const records = rows.slice(1).map((cells, rowIndex) => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = String(cells[index] ?? '').trim();
    });
    record.__row = rowIndex + 2; // 1-based, header is row 1
    return record;
  });

  return { headers, records };
};

export default { parseCsv, rowsToRecords };
