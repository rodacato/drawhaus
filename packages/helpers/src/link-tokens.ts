/**
 * Links that let in whoever has them, in the API and in the pages of the app. A new route with a
 * token in its path has to be added here, and its page also in apps/frontend/nginx.conf.
 */
const TOKEN_PATHS =
  /(\/api\/(?:auth\/(?:invite|reset-password)|workspaces\/invite|share\/link|board-files\/shared)\/|(?<!\/api)\/(?:reset-password|invite|workspace-invite|share|embed)\/)[^/?#\s"']+/gi;
const TOKEN_PARAMS = /((?:^|[?&])(?:code|state|invite|redirect)=)[^&#\s"']*/gi;

/** A text for a log or an error report, with the tokens of its URLs hidden. */
export function hideLinkTokens(text: string): string {
  return text.replace(TOKEN_PATHS, "$1[hidden]").replace(TOKEN_PARAMS, "$1[hidden]");
}

/** Hides them in every text of a Sentry event or span, which repeat the URL in many fields. */
export function withoutLinkTokens<T extends object>(report: T): T {
  const seen = new WeakSet<object>();
  const clean = (node: object) => {
    if (seen.has(node)) return;
    seen.add(node);
    for (const [key, value] of Object.entries(node)) {
      // Live objects of the SDK, which it never sends.
      if (key === "sdkProcessingMetadata") continue;
      if (typeof value === "string") (node as Record<string, unknown>)[key] = hideLinkTokens(value);
      else if (typeof value === "object" && value !== null) clean(value);
    }
  };
  clean(report);
  return report;
}
