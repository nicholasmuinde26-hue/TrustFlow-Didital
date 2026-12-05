export const errorHandler = (err, req, res, next) => {
  // ----------------------------------------
  // 1. Default status
  // ----------------------------------------

  let statusCode = err.statusCode || 500;

  // ----------------------------------------
  // 2. Default message
  // ----------------------------------------

  let message =
    err.message || "Internal server error";

  // ----------------------------------------
  // 3. Mongoose duplicate key error
  // ----------------------------------------

  if (err.code === 11000) {
    statusCode = 409;

    const duplicateField =
      Object.keys(err.keyPattern || {})[0] || "field";

    message =
      `A record with this ${duplicateField} already exists`;
  }

  // ----------------------------------------
  // 4. Mongoose validation error
  // ----------------------------------------

  if (err.name === "ValidationError") {
    statusCode = 400;

    message = Object.values(err.errors)
      .map((error) => error.message)
      .join(", ");
  }

  // ----------------------------------------
  // 5. Mongoose invalid ObjectId
  // ----------------------------------------

  if (err.name === "CastError") {
    statusCode = 400;

    message = `Invalid ${err.path}`;
  }

  // ----------------------------------------
  // 6. Structured error logging
  //    One JSON line per error, grep-friendly. Stacks are only
  //    attached to 5xx — 4xx are routine client errors and would
  //    drown the log in noise. Sensitive fields (passwords, tokens,
  //    OTPs, phone numbers) are never logged here.
  // ----------------------------------------

  const isServerError = statusCode >= 500;

  console.error(JSON.stringify({
    level: isServerError ? "error" : "warn",
    event: "request_error",
    method: req.method,
    url: req.originalUrl,
    status: statusCode,
    errorName: err.name,
    errorCode: err.code,
    message: err.message,
    ...(req.requestId && { requestId: req.requestId }),
    ...(req.user?._id && { userId: String(req.user._id) }),
    ...(isServerError && { stack: err.stack }),
  }));

  // ----------------------------------------
  // 7. Hide internal errors in production
  // ----------------------------------------

  if (
    statusCode === 500 &&
    process.env.NODE_ENV === "production"
  ) {
    message = "Internal server error";
  }

  // ----------------------------------------
  // 8. Send response
  // ----------------------------------------

  // A STRING err.code is a deliberate machine-readable signal for the
  // client (e.g. LEADERSHIP_PIN_REQUIRED, LEADERSHIP_STEP_UP_REQUIRED)
  // and must survive into production — the frontend keys its PIN prompt
  // off it. Mongo's own err.code is numeric (11000), so this narrowing
  // keeps driver internals out of the response.
  const clientCode = typeof err.code === "string" ? err.code : undefined;

  res.status(statusCode).json({
    success: false,
    message,

    ...(clientCode && { code: clientCode }),
    ...(err.stepUpAction && { stepUpAction: err.stepUpAction }),

    // Verification step-up payloads — the client renders an unlock sheet
    // from these without a second request.
    ...(err.requiredLevel && { requiredLevel: err.requiredLevel }),
    ...(err.currentLevel && { currentLevel: err.currentLevel }),
    ...(Array.isArray(err.nextSteps) && { nextSteps: err.nextSteps }),

    ...(process.env.NODE_ENV !== "production" && {
      error: err.name,
      stack: err.stack,
    }),
  });
};