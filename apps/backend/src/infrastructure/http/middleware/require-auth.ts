import type { NextFunction, Request, Response } from "express";
import { parseCookie } from "cookie";
import type { GetCurrentUserUseCase } from "../../../application/use-cases/auth/get-current-user";
import type { AuthedRequest } from "./async-handler";
import { config } from "../../config";

export function createRequireAuth(getCurrentUser: GetCurrentUserUseCase) {
  return async function requireAuth(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const cookieHeader = req.headers.cookie;
      const token = cookieHeader ? (parseCookie(cookieHeader)[config.cookieName] ?? null) : null;
      const user = await getCurrentUser.execute(token);

      if (user.disabled) {
        res.status(403).json({ error: "Account is disabled" });
        return;
      }

      // A page can outlive the session it was opened with, and must not write as who came after.
      const pageUser = req.get("X-Page-User");
      if (pageUser && pageUser !== user.id) {
        res.status(409).json({
          ok: false,
          reason: "other-person",
          error: "Somebody else signed in on this browser. Reload the page to go on.",
        });
        return;
      }

      (req as AuthedRequest).authUser = user;
      next();
    } catch {
      res.status(401).json({ error: "Unauthorized" });
    }
  };
}
