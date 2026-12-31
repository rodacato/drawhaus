import type { Request, Response, NextFunction } from "express";
import type { ApiKeyAuthedRequest } from "./require-api-key";

/** For `/v1`, where the method says if a request changes something. MCP hides its tools instead. */
export function refuseReadOnlyKey(req: Request, res: Response, next: NextFunction): void {
  const reads = req.method === "GET" || req.method === "HEAD";
  if ((req as ApiKeyAuthedRequest).apiKeyReadOnly && !reads) {
    res.status(403).json({ error: "This API key is read-only" });
    return;
  }
  next();
}
