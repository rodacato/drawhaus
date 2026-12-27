import type { Request, RequestHandler } from "express";
import { parseCookie } from "cookie";
import type {
  CheckMaintenanceUseCase,
  MaintenanceVerdict,
} from "../../../application/use-cases/admin/check-maintenance";
import { MaintenanceError } from "../../../domain/errors";
import { config } from "../../config";
import { sessionTokenOf } from "../session-cookie";

const RETRY_AFTER_SECONDS = 300;

/** What an admin without a session needs to get one, also after losing the password. */
const SIGN_IN = [
  /^(GET|HEAD) \/api\/(setup\/status|auth\/(setup-status|me))\/?$/i,
  /^(GET|HEAD) \/api\/auth\/(google|github)\/?$/i,
  /^GET \/api\/auth\/reset-password\/[^/]+\/?$/i,
  /^POST \/api\/auth\/(login|logout|forgot-password|reset-password)\/?$/i,
];

const OAUTH_CALLBACK = /^(GET|HEAD) \/api\/auth\/(google|github)\/callback\/?$/i;

/** Links that the browser opens as a page, to connect an account. */
const OAUTH_CONNECT = /^(GET|HEAD) \/api\/auth\/(google\/drive|link\/(google|github))\/?$/i;

/** What works without a session: there, an old cookie is no reason to ask for a new sign-in. */
const PUBLIC = [
  /^(GET|HEAD) \/api\/share\/link\//i,
  /^\w+ \/api\/board-files\/shared\//i,
  /^(GET|HEAD) \/api\/(workspaces|auth)\/invite\//i,
  /^POST \/api\/auth\/(register|accept-invite)\/?$/i,
];

/** The same callback signs in, links an account and connects Drive: its cookie says which. */
function linksAnAccount(req: Request): boolean {
  try {
    const { flow } = JSON.parse(parseCookie(req.headers.cookie ?? "").drawhaus_oauth_state ?? "");
    return flow === "link" || flow === "drive";
  } catch {
    return false;
  }
}

/** Mount it after a rate limit: it reads the settings on every request, so a change applies at once. */
export function createMaintenanceGate(checkMaintenance: CheckMaintenanceUseCase): RequestHandler {
  return async (req, res, next) => {
    const target = `${req.method} ${req.baseUrl}${req.path}`;
    const matches = (routes: RegExp[]) => routes.some((route) => route.test(target));
    const isCallback = OAUTH_CALLBACK.test(target);
    if (isCallback ? !linksAnAccount(req) : matches(SIGN_IN)) {
      return next();
    }
    let verdict: MaintenanceVerdict;
    try {
      verdict = await checkMaintenance.execute(sessionTokenOf(req.headers.cookie));
    } catch (error) {
      return next(error);
    }
    if (verdict === "open") return next();
    // The browser itself is on this address, so an answer in JSON would be the page.
    if (isCallback || OAUTH_CONNECT.test(target)) {
      return res.redirect(`${config.frontendUrl}/login?error=maintenance`);
    }
    // It may be an admin, who has to sign in again to turn maintenance off.
    if (verdict === "session-ended" && /^\w+ \/api\//i.test(target) && !matches(PUBLIC)) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    return res
      .status(503)
      .set("Retry-After", String(RETRY_AFTER_SECONDS))
      .json({ error: new MaintenanceError().message, code: "maintenance" });
  };
}
