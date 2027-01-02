import { useCallback, useEffect, useRef, useState } from "react";
import { diagramsApi } from "@/api/diagrams";
import { foldersApi, type Folder } from "@/api/folders";
import { tagsApi, type Tag } from "@/api/tags";
import { workspacesApi, type Workspace } from "@/api/workspaces";
import { sortByUpdated, filterStarred } from "@/lib/diagram-filters";
import type { Diagram } from "@/components/shared/DiagramTypes";

export type { Diagram };
export type SidebarView =
  "all" | "recent" | "starred" | "unfiled" | "folder" | "templates" | "trash";

/** The ones that show every workspace. */
const GLOBAL_VIEWS: ReadonlySet<SidebarView> = new Set(["recent", "starred", "templates", "trash"]);

type ToastFn = (msg: string, type?: "success" | "error" | "info") => void;

export interface UseDashboardDataParams {
  sidebarView: SidebarView;
  folderId: string | null | undefined;
  /** The one of the URL. When the person is not in it, they see Recent. */
  linkedWorkspaceId?: string | null;
  searchQuery: string;
  toast: ToastFn;
}

function workspaceParams(workspaceId: string, folderId: string | null | undefined) {
  if (folderId === undefined) return { workspaceId };
  return { workspaceId, folderId: folderId ?? "null" };
}

export function useDashboardData({
  sidebarView: linkedView,
  folderId,
  linkedWorkspaceId = null,
  searchQuery,
  toast,
}: UseDashboardDataParams) {
  const [diagrams, setDiagrams] = useState<Diagram[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  // Of every workspace, for the views that mix their boards. Null in the view of one workspace.
  const [everyFolder, setEveryFolder] = useState<Folder[] | null>(null);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);

  // Workspaces
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspacesLoad, setWorkspacesLoad] = useState<"pending" | "done" | "failed">("pending");
  const [lastWorkspaceId, setLastWorkspaceId] = useState<string | null>(() =>
    localStorage.getItem("drawhaus_workspace"),
  );
  const activeWorkspaceId = chooseWorkspace({
    linkedWorkspaceId,
    lastWorkspaceId,
    workspaces,
    workspacesLoad,
  });
  const isOutsideLinked =
    linkedWorkspaceId !== null &&
    workspacesLoad === "done" &&
    !workspaces.some((w) => w.id === linkedWorkspaceId);
  const sidebarView = isOutsideLinked && !GLOBAL_VIEWS.has(linkedView) ? "recent" : linkedView;
  const hasLinkedWorkspace = useRef(false);
  hasLinkedWorkspace.current = linkedWorkspaceId !== null;

  // Load workspaces on mount
  useEffect(() => {
    workspacesApi
      .list()
      .then((res) => {
        const ws = res.workspaces ?? [];
        setWorkspaces(ws);
        setWorkspacesLoad("done");
        const saved = localStorage.getItem("drawhaus_workspace");
        if (saved && ws.some((w) => w.id === saved)) {
          setLastWorkspaceId(saved);
          return;
        }
        const personal = ws.find((w) => w.isPersonal);
        if (!personal) throw new Error("No workspace");
        setLastWorkspaceId(personal.id);
        localStorage.setItem("drawhaus_workspace", personal.id);
      })
      .catch(() => {
        setWorkspacesLoad("failed");
        // Without a workspace its view never loads, so nothing else would end the wait.
        if (localStorage.getItem("drawhaus_workspace") || hasLinkedWorkspace.current) return;
        setLoading(false);
        toast("Could not load your workspaces.", "error");
      });
  }, [toast]);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    localStorage.setItem("drawhaus_workspace", activeWorkspaceId);
    setLastWorkspaceId(activeWorkspaceId);
  }, [activeWorkspaceId]);

  // Load data
  const isGlobalView = GLOBAL_VIEWS.has(sidebarView);

  const newestRequest = useRef(0);
  const loadedView = useRef("");
  // Boards of another workspace or search never show under the heading of this one, also while it loads.
  const scope = computeScope({
    searchQuery,
    isGlobalView,
    // Until the list of workspaces says if the person is in it, nothing else shows in its place.
    workspaceId: activeWorkspaceId ?? linkedWorkspaceId,
  });
  const [shownScope, setShownScope] = useState<string | null>(null);

  const loadView = useCallback(async () => {
    const request = ++newestRequest.current;
    const isNewest = () => request === newestRequest.current;
    const view = JSON.stringify([
      isGlobalView,
      activeWorkspaceId,
      folderId === undefined ? "all" : folderId,
      searchQuery,
    ]);
    if (!activeWorkspaceId && !isGlobalView) return;
    try {
      const params = isGlobalView ? {} : workspaceParams(activeWorkspaceId!, folderId);
      const [foldersRes, diagramsRes, tagsRes, everyRes] = await Promise.all([
        activeWorkspaceId ? foldersApi.list(activeWorkspaceId) : Promise.resolve({ folders: [] }),
        searchQuery ? diagramsApi.search(searchQuery) : diagramsApi.list(params),
        tagsApi.list(),
        isGlobalView || searchQuery ? foldersApi.list() : null,
      ]);
      if (!isNewest()) return;
      setFolders(foldersRes.folders ?? []);
      setEveryFolder(everyRes && (everyRes.folders ?? []));
      setDiagrams(diagramsRes.diagrams ?? (Array.isArray(diagramsRes) ? diagramsRes : []));
      setAllTags(tagsRes.tags ?? []);
      loadedView.current = view;
    } catch {
      if (!isNewest()) return;
      // What is left belongs to another view, and would show under the heading of this one.
      if (loadedView.current !== view) {
        setFolders([]);
        setEveryFolder(null);
        setDiagrams([]);
        loadedView.current = "";
      }
      toast("Could not load dashboard data.", "error");
    }
    setShownScope(scope);
    setLoading(false);
  }, [folderId, searchQuery, activeWorkspaceId, isGlobalView, scope, toast]);

  // An action can end after the view changed, so it reloads what is on screen by then.
  const current = useRef({ loadView, activeWorkspaceId });

  useEffect(() => {
    current.current = { loadView, activeWorkspaceId };
    loadView();
  }, [loadView, activeWorkspaceId]);

  const loadData = useCallback(() => current.current.loadView(), []);

  /** What the server answered to a save, so that the page has it even if the next load fails. */
  const showFolder = useCallback((saved: Folder) => {
    const put = (list: Folder[]) => list.map((folder) => (folder.id === saved.id ? saved : folder));
    setFolders(put);
    setEveryFolder((list) => list && put(list));
  }, []);

  /** When the active one is gone, the personal one takes its place as the last one used. */
  const refreshWorkspaces = useCallback(async (): Promise<void> => {
    const { workspaces: list = [] } = await workspacesApi.list();
    setWorkspaces(list);
    setWorkspacesLoad("done");
    const personal = list.find((w) => w.isPersonal);
    if (!personal || list.some((w) => w.id === current.current.activeWorkspaceId)) {
      await loadData();
      return;
    }
    setLastWorkspaceId(personal.id);
  }, [loadData]);

  // Derived data
  // A search looks everywhere, whatever view it starts from.
  const isRecent = sidebarView === "recent" && !searchQuery;
  const isStarred = sidebarView === "starred" && !searchQuery;
  const isTemplates = sidebarView === "templates" && !searchQuery;
  const isTrash = sidebarView === "trash" && !searchQuery;
  const isWorkspaceView = sidebarView === "all" && !searchQuery;

  const isSwitching = scope !== null && shownScope !== scope;

  const displayDiagrams = (() => {
    if (isRecent) return sortByUpdated(diagrams).slice(0, 10);
    if (isStarred) return filterStarred(diagrams);
    return diagrams;
  })();

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);

  const heading = computeHeading({
    searchQuery,
    isRecent,
    isStarred,
    isTemplates,
    isTrash,
    activeWorkspace,
  });
  const subtitle = computeSubtitle({
    searchQuery,
    isRecent,
    isStarred,
    isTemplates,
    isTrash,
    isWorkspaceView,
    activeWorkspace,
    resultCount: isSwitching ? null : displayDiagrams.length,
  });

  return {
    diagrams,
    setDiagrams,
    folders,
    everyFolder,
    showFolder,
    allTags,
    setAllTags,
    workspaces,
    hasWorkspacesError: workspacesLoad === "failed",
    hasEveryWorkspace: workspacesLoad === "done",
    setWorkspaces,
    refreshWorkspaces,
    activeWorkspaceId,
    loading,
    isSwitching,
    loadData,
    displayDiagrams,
    activeWorkspace,
    heading,
    subtitle,
    isRecent,
    isStarred,
    isTemplates,
    isTrash,
    isWorkspaceView,
  };
}

function chooseWorkspace({
  linkedWorkspaceId,
  lastWorkspaceId,
  workspaces,
  workspacesLoad,
}: {
  linkedWorkspaceId: string | null;
  lastWorkspaceId: string | null;
  workspaces: Workspace[];
  workspacesLoad: "pending" | "done" | "failed";
}): string | null {
  if (!linkedWorkspaceId || linkedWorkspaceId === lastWorkspaceId) return lastWorkspaceId;
  if (workspacesLoad === "pending") return null;
  const isMember = workspaces.some((w) => w.id === linkedWorkspaceId);
  return isMember || workspacesLoad === "failed" ? linkedWorkspaceId : lastWorkspaceId;
}

function computeScope({
  searchQuery,
  isGlobalView,
  workspaceId,
}: {
  searchQuery: string;
  isGlobalView: boolean;
  workspaceId: string | null;
}): string | null {
  if (searchQuery) return `search:${searchQuery}`;
  return isGlobalView ? "everywhere" : workspaceId;
}

interface HeadingParams {
  searchQuery: string;
  isRecent: boolean;
  isStarred: boolean;
  isTemplates: boolean;
  isTrash: boolean;
  activeWorkspace: Workspace | undefined;
}

function computeHeading({
  searchQuery,
  isRecent,
  isStarred,
  isTemplates,
  isTrash,
  activeWorkspace,
}: HeadingParams): string {
  if (searchQuery) return `Search: "${searchQuery}"`;
  if (isRecent) return "Recent";
  if (isStarred) return "Starred";
  if (isTemplates) return "My Templates";
  if (isTrash) return "Trash";
  if (activeWorkspace) return activeWorkspace.isPersonal ? "Personal" : activeWorkspace.name;
  return "Diagrams";
}

interface SubtitleParams extends HeadingParams {
  isWorkspaceView: boolean;
  /** Null until the results arrive. */
  resultCount: number | null;
}

function computeSubtitle({
  searchQuery,
  isRecent,
  isStarred,
  isTemplates,
  isTrash,
  isWorkspaceView,
  activeWorkspace,
  resultCount,
}: SubtitleParams): string {
  if (searchQuery) {
    if (resultCount === null) return "Searching...";
    const plural = resultCount !== 1 ? "s" : "";
    return `${resultCount} result${plural}`;
  }
  if (isRecent) return "Recently edited diagrams";
  if (isStarred) return "Your starred diagrams";
  if (isTrash) return "Deleted diagrams stay here for 30 days";
  if (isTemplates) return "Your saved templates — double-click to rename";
  if (isWorkspaceView && activeWorkspace) {
    return activeWorkspace.isPersonal ? "Personal workspace" : `${activeWorkspace.name} workspace`;
  }
  return "Manage and organize your visual workflows";
}
