/**
 * Request sanitization — strips MongoDB operator keys before they can
 * reach a query.
 *
 * There is no validation library in this codebase, so ad-hoc service
 * checks are the only guard. A body like {"phone": {"$ne": null}} would
 * otherwise flow straight into a `findOne({ phone: body.phone })` and
 * match any user. This middleware removes:
 *
 *  - keys starting with '$'        ({"$ne": null}, {"$gt": ""})
 *  - keys containing '.'           ({"a.b": 1} — dot-notation injection)
 *  - __proto__ / constructor / prototype   (prototype pollution)
 *
 * from req.body, req.query and req.params, recursively. Legitimate nested
 * objects (arrays, plain objects) are preserved.
 */

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const sanitizeValue = (value, depth = 0) => {
  if (depth > 20) return value; // guard against pathological nesting

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      value[i] = sanitizeValue(value[i], depth + 1);
    }
    return value;
  }

  if (!isPlainObject(value)) return value;

  for (const key of Object.keys(value)) {
    if (
      key.startsWith("$") ||
      key.includes(".") ||
      DANGEROUS_KEYS.has(key)
    ) {
      delete value[key];
      continue;
    }
    value[key] = sanitizeValue(value[key], depth + 1);
  }
  return value;
};

const sanitizeRequest = (req, _res, next) => {
  try {
    if (req.body && typeof req.body === "object") sanitizeValue(req.body);
    if (req.query && typeof req.query === "object") sanitizeValue(req.query);
    if (req.params && typeof req.params === "object") sanitizeValue(req.params);
  } catch {
    // Sanitization must never break a request — worst case the raw value
    // reaches the service layer exactly as it did before this middleware.
  }
  next();
};

export default sanitizeRequest;
