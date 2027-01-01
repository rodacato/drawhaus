import type { SidebarView } from "@/lib/hooks/useDashboardData";

const NAMED_VIEWS = ["starred", "templates", "trash"] as const;
type NamedView = (typeof NAMED_VIEWS)[number];

const VIEW_LABELS: Record<NamedView, string> = {
  starred: "Starred",
  templates: "My Templates",
  trash: "Trash",
};

function namedView(params: URLSearchParams): NamedView | undefined {
  return NAMED_VIEWS.find((view) => view === params.get("view"));
}

/** Without any parameter the dashboard shows Recent. */
export function sidebarViewOf(params: URLSearchParams): SidebarView {
  const view = namedView(params);
  if (view) return view;
  const folderId = params.get("folderId");
  if (folderId) return folderId === "null" ? "unfiled" : "folder";
  return params.has("workspace") ? "all" : "recent";
}

/** A search keeps the view that it started from, so that ending it goes back there. */
export function withSearch(params: URLSearchParams, query: string): URLSearchParams {
  const next = new URLSearchParams(params);
  if (query) next.set("q", query);
  else next.delete("q");
  return next;
}

/** What a board has to know to lead back to the dashboard as it was. */
export type ReturnState = { from: string };

function placeLabel(params: URLSearchParams): string {
  const query = params.get("q");
  if (query) return `the search "${query}"`;
  const view = namedView(params);
  if (view) return VIEW_LABELS[view];
  return sidebarViewOf(params) === "recent" ? "Recent" : "the workspace";
}

/** Where the board was opened, or its workspace when it was opened from a link. */
export function returnPlace(
  state: unknown,
  workspaceId: string | null | undefined,
): { to: string; label: string } | null {
  const from = (state as Partial<ReturnState> | null)?.from;
  let to: string;
  if (from === "/dashboard" || from?.startsWith("/dashboard?")) to = from;
  else if (workspaceId) to = `/dashboard?${new URLSearchParams({ workspace: workspaceId })}`;
  else return null;
  return { to, label: `Back to ${placeLabel(new URLSearchParams(to.split("?")[1]))}` };
}
