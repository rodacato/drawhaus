import type { IntegrationKey } from "../domain/entities/integration-secret";
import { config } from "./config";

const CALLBACK_PATHS: Partial<Record<IntegrationKey, string>> = {
  GOOGLE_REDIRECT_URI: "/api/auth/google/callback",
  GH_REDIRECT_URI: "/api/auth/github/callback",
};

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : "");
const isLocal = (url: string) => URL.canParse(url) && new URL(url).hostname === "localhost";

/** Whoever runs the server sets these. An admin of the app cannot change them. */
function isOwnHost(url: URL): boolean {
  // In development each app has its own port of the same machine.
  if (isLocal(config.frontendUrl) && isLocal(url.href)) return true;
  const own = [
    hostOf(`https://${config.apiHost}`),
    hostOf(config.frontendUrl),
    hostOf(process.env.GOOGLE_REDIRECT_URI ?? ""),
    hostOf(process.env.GH_REDIRECT_URI ?? ""),
  ];
  return own.includes(url.host);
}

/**
 * Google and GitHub send the sign-in codes to this address, so another host would receive the ones
 * of everybody. Returns why a value is refused, or null.
 */
export function redirectUriProblem(key: string, value: string): string | null {
  const path = CALLBACK_PATHS[key as IntegrationKey];
  if (!path) return null;

  const url = URL.canParse(value) ? new URL(value) : null;
  const secure = url?.protocol === "https:" || config.frontendUrl.startsWith("http:");
  // The exact text, so nothing else fits in the address: a user, a query or another path.
  if (url && secure && value === `${url.origin}${path}` && isOwnHost(url)) {
    return null;
  }
  return `The redirect URI has to be the address of this server, https://<API host>${path}. If the API has its own host, set API_HOST on the server first.`;
}
