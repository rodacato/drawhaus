import type { RequestHandler } from "express";
import type { SiteSettingsRepository } from "../../../domain/ports/site-settings-repository";

const ALLOWED_PREFIXES = [
  "/health",
  "/api/version",
  "/api/site/status",
  "/api/auth/setup-status",
  "/api/auth/register",
  "/api/auth/login",
  "/api/auth/me",
  "/api/auth/google",
  "/api/auth/github",
  "/api/auth/invite",
  "/api/auth/accept-invite",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/setup",
  "/api/share",
  "/embed/",
];

export function createSetupLock(siteSettingsRepo: SiteSettingsRepository): {
  middleware: RequestHandler;
  invalidate: () => void;
} {
  let cached: boolean | null = null;
  let cacheTime = 0;
  const CACHE_TTL = 30_000;

  const middleware: RequestHandler = async (req, res, next) => {
    // Only cache when setupCompleted is true (it never reverts to false).
    // When false, always re-check so that auto-setup via first registration
    // is picked up immediately instead of waiting for the cache TTL.
    if (!cached || Date.now() - cacheTime > CACHE_TTL) {
      try {
        const settings = await siteSettingsRepo.get();
        cached = settings.setupCompleted;
        cacheTime = Date.now();
      } catch (error) {
        return next(error);
      }
    }

    if (cached) return next();

    if (ALLOWED_PREFIXES.some((p) => req.path.startsWith(p))) {
      return next();
    }

    return res.status(403).json({ error: "setup_required", redirect: "/setup" });
  };

  const invalidate = () => {
    cached = null;
  };

  return { middleware, invalidate };
}
