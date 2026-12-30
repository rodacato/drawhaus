import type { ErrorRequestHandler } from "express";

// Express's default handler prints the stack with console.error across many lines.
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // The message of Express repeats the part of the URL that it could not decode.
  if (err instanceof URIError && !res.headersSent) {
    req.log.warn("rejected request: malformed URL");
    res.status(400).json({ error: "Invalid URL" });
    return;
  }
  const status = Number(err?.status ?? err?.statusCode);
  const clientError = status >= 400 && status < 500;
  if (clientError) {
    req.log.warn({ err }, "rejected request");
  } else {
    req.log.error({ err }, "unhandled request error");
  }
  if (res.headersSent) {
    next(err);
    return;
  }
  res
    .status(clientError ? status : 500)
    .json({ error: clientError ? err.message : "Internal server error" });
};
