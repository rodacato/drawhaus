import type { RequestHandler } from "express";
import { hideLinkTokens } from "@drawhaus/helpers";

const UNLOGGED_PATHS = new Set(["/metrics", "/health", "/v1/health"]);

export const requestLogger: RequestHandler = (req, res, next) => {
  if (UNLOGGED_PATHS.has(req.path)) {
    next();
    return;
  }

  const start = Date.now();

  res.on("finish", () => {
    const duration = Date.now() - start;
    const url = hideLinkTokens(req.originalUrl);
    req.log.info(
      { method: req.method, url, status: res.statusCode, duration },
      `${req.method} ${url} ${res.statusCode} ${duration}ms`,
    );
  });

  next();
};
