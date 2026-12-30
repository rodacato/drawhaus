import type { IntegrationKey } from "../domain/entities/integration-secret";
import { config } from "./config";

const CALLBACK_PATHS: Partial<Record<IntegrationKey, string>> = {
  GOOGLE_REDIRECT_URI: "/api/auth/google/callback",
  GH_REDIRECT_URI: "/api/auth/github/callback",
};

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : "");
const isLocal = (url: string) => URL.canParse(url) && new URL(url).hostname === "localhost";

/** Without the differences that do not matter: spaces around it, capitals in the host, `:443`. */
export function normalizeRedirectUri(key: string, value: string): string {
  const isRedirectUri = key in CALLBACK_PATHS;
  return isRedirectUri && URL.canParse(value) ? new URL(value).href : value;
}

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

  const address = normalizeRedirectUri(key, value);
  // An API behind a path prefix has its own callback, which only the environment can say.
  if (address === normalizeRedirectUri(key, process.env[key] ?? "")) return null;

  const url = URL.canParse(address) ? new URL(address) : null;
  const secure = url?.protocol === "https:" || config.frontendUrl.startsWith("http:");
  // The exact text, so nothing else fits in the address: a user, a query or another path.
  const isCallback = !!url && secure && address === `${url.origin}${path}`;
  if (isCallback && isOwnHost(url)) return null;
  if (isCallback) {
    return `The redirect URI has to be on a host of this server, and ${url.host} is not one that it knows. If the API has its own host, set API_HOST on the server first.`;
  }
  return `The redirect URI has to be https://<API host>${path}. To use another path, set ${key} on the server.`;
}
