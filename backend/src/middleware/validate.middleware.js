import { z } from "zod";

import AppError from "../utils/AppError.js";

/**
 * Schema validation middleware. zod strips unknown keys by default, which
 * doubles as mass-assignment protection: only declared fields reach the
 * service layer.
 *
 *   router.post('/x', validate({ body: mySchema, query: otherSchema }), handler)
 *
 * On failure responds 400 with the first few issues — never echoes the
 * submitted values back (they may contain secrets like passwords/PINs).
 */
export const validate = ({ body, query, params } = {}) => (req, res, next) => {
  try {
    if (body) req.body = body.parse(req.body ?? {});
    if (query) req.query = query.parse(req.query ?? {});
    if (params) req.params = params.parse(req.params ?? {});
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issues = error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`);
      return next(new AppError(`Invalid request — ${issues.join("; ")}`, 400));
    }
    next(error);
  }
};

export default validate;
