import { parseCookie } from "cookie";
import { config } from "../config";

export function sessionTokenOf(cookieHeader: string | undefined): string | null {
  return cookieHeader ? (parseCookie(cookieHeader)[config.cookieName] ?? null) : null;
}
