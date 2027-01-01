import { describe, test, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useDashboardData, type UseDashboardDataParams } from "../lib/hooks/useDashboardData";
import { diagramsApi } from "../api/diagrams";
import { foldersApi } from "../api/folders";
import { tagsApi } from "../api/tags";
import { workspacesApi, type Workspace } from "../api/workspaces";

const personal: Workspace = {
  id: "ws-personal",
  name: "Personal",
  description: "",
  ownerId: "u1",
  isPersonal: true,
  color: "#fff",
  icon: "p",
  createdAt: "",
  updatedAt: "",
};
const team: Workspace = {
  id: "ws-team",
  name: "Team",
  description: "",
  ownerId: "u1",
  isPersonal: false,
  color: "#000",
  icon: "t",
  createdAt: "",
  updatedAt: "",
};

function stubAllApis(
  overrides: {
    workspaces?: Workspace[];
    diagrams?: unknown;
    folders?: unknown[];
    tags?: unknown[];
  } = {},
) {
  vi.spyOn(workspacesApi, "list").mockResolvedValue({
    workspaces: overrides.workspaces ?? [personal],
  });
  vi.spyOn(foldersApi, "list").mockResolvedValue({ folders: overrides.folders ?? [] } as never);
  vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: (overrides.tags ?? []) as never });
  vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: overrides.diagrams ?? [] } as never);
  vi.spyOn(diagramsApi, "search").mockResolvedValue({
    diagrams: overrides.diagrams ?? [],
  } as never);
}

describe("useDashboardData", () => {
  let toast: Mock<UseDashboardDataParams["toast"]>;

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    toast = vi.fn<UseDashboardDataParams["toast"]>();
  });

  afterEach(() => {
    localStorage.clear();
  });

  test("on mount loads workspaces and auto-picks personal when none stored", async () => {
    stubAllApis();
    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "", toast }),
    );
    await waitFor(() => {
      expect(result.current.activeWorkspaceId).toBe("ws-personal");
    });
    expect(localStorage.getItem("drawhaus_workspace")).toBe("ws-personal");
  });

  test("respects stored workspaceId from localStorage when it matches an existing workspace", async () => {
    localStorage.setItem("drawhaus_workspace", "ws-team");
    stubAllApis({ workspaces: [personal, team] });
    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "", toast }),
    );
    await waitFor(() => {
      expect(result.current.activeWorkspaceId).toBe("ws-team");
    });
  });

  test("falls back to personal when stored workspaceId no longer exists", async () => {
    localStorage.setItem("drawhaus_workspace", "ghost-id");
    stubAllApis({ workspaces: [personal, team] });
    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "", toast }),
    );
    await waitFor(() => {
      expect(result.current.activeWorkspaceId).toBe("ws-personal");
    });
  });

  describe("the workspace of the URL", () => {
    const open = (linkedWorkspaceId: string) =>
      renderHook(() =>
        useDashboardData({
          sidebarView: "all",
          folderId: undefined,
          linkedWorkspaceId,
          searchQuery: "",
          toast,
        }),
      );

    beforeEach(() => localStorage.setItem("drawhaus_workspace", "ws-personal"));

    test("goes before the last one used, and is the last one from then on", async () => {
      stubAllApis({ workspaces: [personal, team] });
      const { result } = open("ws-team");

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.heading).toBe("Team");
      expect(vi.mocked(diagramsApi.list).mock.calls).toEqual([[{ workspaceId: "ws-team" }]]);
      expect(localStorage.getItem("drawhaus_workspace")).toBe("ws-team");
    });

    test("gives way to Recent, without an error, when the person is not in it", async () => {
      stubAllApis({ workspaces: [personal] });
      const { result } = open("ws-of-others");

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.heading).toBe("Recent");
      expect(vi.mocked(diagramsApi.list).mock.calls).toEqual([[{}]]);
      expect(localStorage.getItem("drawhaus_workspace")).toBe("ws-personal");
      expect(toast).not.toHaveBeenCalled();
    });

    test("shows nothing of the view before it while the workspaces load", async () => {
      stubAllApis({ workspaces: [personal, team], diagrams: [{ id: "d1", title: "Any" }] });
      let answer: (value: never) => void = () => {};
      vi.spyOn(workspacesApi, "list").mockReturnValue(new Promise((done) => (answer = done)));
      const { result, rerender } = renderHook(
        (view: Pick<UseDashboardDataParams, "sidebarView" | "linkedWorkspaceId">) =>
          useDashboardData({ ...view, folderId: undefined, searchQuery: "", toast }),
        { initialProps: { sidebarView: "recent" } },
      );
      await waitFor(() => expect(result.current.diagrams).toHaveLength(1));

      rerender({ sidebarView: "all", linkedWorkspaceId: "ws-team" });
      expect(result.current.isSwitching).toBe(true);

      await act(async () => answer({ workspaces: [personal, team] } as never));
      await waitFor(() => expect(result.current.isSwitching).toBe(false));
      expect(result.current.heading).toBe("Team");
    });

    test("loads although the list of workspaces fails", async () => {
      localStorage.clear();
      stubAllApis();
      vi.spyOn(workspacesApi, "list").mockRejectedValue(new Error("boom"));
      const { result } = open("ws-team");

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(vi.mocked(diagramsApi.list).mock.calls).toEqual([[{ workspaceId: "ws-team" }]]);

      // Later the list arrives, and the workspace is gone.
      vi.spyOn(workspacesApi, "list").mockResolvedValue({ workspaces: [personal] });
      await act(() => result.current.refreshWorkspaces());
      await waitFor(() => expect(result.current.heading).toBe("Recent"));
    });
  });

  test("loadData populates diagrams, folders and tags after workspace is set", async () => {
    const diagrams = [
      {
        id: "d1",
        title: "One",
        folderId: null,
        thumbnail: null,
        updatedAt: "2026-06-01T00:00:00Z",
      },
    ];
    const folders = [{ id: "f1", name: "Inbox" }];
    const tags = [{ id: "t1", name: "Red", color: "#f00" }];
    stubAllApis({ diagrams, folders, tags });

    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.diagrams.length).toBe(1);
    });
    expect(result.current.folders).toEqual(folders);
    expect(result.current.allTags).toEqual(tags);
  });

  test("uses search endpoint when searchQuery is non-empty", async () => {
    stubAllApis();
    const searchSpy = vi.spyOn(diagramsApi, "search").mockResolvedValue({ diagrams: [] } as never);
    const listSpy = vi.spyOn(diagramsApi, "list");

    renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "hello", toast }),
    );

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith("hello");
    });
    expect(listSpy).not.toHaveBeenCalled();
  });

  test("passes folderId='null' string to diagrams.list when folderId param is null", async () => {
    stubAllApis();
    const listSpy = vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [] } as never);

    renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: null, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalled();
    });
    const lastCall = listSpy.mock.calls.at(-1)?.[0];
    expect(lastCall).toMatchObject({ workspaceId: "ws-personal", folderId: "null" });
  });

  test("global view (templates) skips workspace and folder params", async () => {
    stubAllApis();
    const listSpy = vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [] } as never);

    renderHook(() =>
      useDashboardData({ sidebarView: "templates", folderId: undefined, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalled();
    });
    expect(listSpy.mock.calls.at(-1)?.[0]).toEqual({});
  });

  test("surfaces loadData errors via toast and still sets loading=false", async () => {
    vi.spyOn(workspacesApi, "list").mockResolvedValue({ workspaces: [personal] });
    vi.spyOn(foldersApi, "list").mockRejectedValue(new Error("boom"));
    vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: [] });
    vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [] } as never);

    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.diagrams).toEqual([]);
    expect(toast).toHaveBeenCalledWith("Could not load dashboard data.", "error");
  });

  test("a failed load clears the boards of another workspace, and keeps those of the same one", async () => {
    stubAllApis({ workspaces: [personal, team], diagrams: [{ id: "d1", title: "Mine" }] });
    const { result, rerender } = renderHook(
      (linked: Pick<UseDashboardDataParams, "linkedWorkspaceId">) =>
        useDashboardData({
          ...linked,
          sidebarView: "all",
          folderId: undefined,
          searchQuery: "",
          toast,
        }),
      { initialProps: {} },
    );
    await waitFor(() => expect(result.current.diagrams).toHaveLength(1));

    vi.spyOn(diagramsApi, "list").mockRejectedValue(new Error("offline"));
    await act(() => result.current.loadData());
    expect(result.current.diagrams).toHaveLength(1);

    rerender({ linkedWorkspaceId: "ws-team" });
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(result.current.activeWorkspace?.name).toBe("Team");
    expect(result.current.diagrams).toEqual([]);
  });

  test("stops waiting, and says so, when the workspaces fail and none is saved", async () => {
    stubAllApis();
    vi.spyOn(workspacesApi, "list").mockRejectedValue(new Error("boom"));

    // As the page does with ?folderId=x: it starts in Recent, and then goes to the folder.
    const { result, rerender } = renderHook(
      (view: Pick<UseDashboardDataParams, "sidebarView">) =>
        useDashboardData({ ...view, folderId: "x", searchQuery: "", toast }),
      { initialProps: { sidebarView: "recent" } },
    );
    rerender({ sidebarView: "folder" });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.diagrams).toEqual([]);
    expect(toast.mock.calls).toEqual([["Could not load your workspaces.", "error"]]);
  });

  test("a failed load of the unfiled boards does not leave those that are in folders", async () => {
    stubAllApis({ diagrams: [{ id: "d1", title: "Filed", folderId: "f1" }] });
    const { result, rerender } = renderHook(
      ({ folderId }: { folderId: string | null | undefined }) =>
        useDashboardData({ sidebarView: "all", folderId, searchQuery: "", toast }),
      { initialProps: { folderId: undefined as string | null | undefined } },
    );
    await waitFor(() => expect(result.current.diagrams).toHaveLength(1));

    vi.spyOn(diagramsApi, "list").mockRejectedValue(new Error("offline"));
    rerender({ folderId: null });
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(result.current.diagrams).toEqual([]);
  });

  test("says that it is switching until the boards of the new workspace arrive", async () => {
    stubAllApis({ workspaces: [personal, team], diagrams: [{ id: "d1", title: "Mine" }] });
    const { result, rerender } = renderHook(
      (linked: Pick<UseDashboardDataParams, "linkedWorkspaceId">) =>
        useDashboardData({
          ...linked,
          sidebarView: "all",
          folderId: undefined,
          searchQuery: "",
          toast,
        }),
      { initialProps: {} },
    );
    await waitFor(() => expect(result.current.diagrams).toHaveLength(1));
    expect(result.current.isSwitching).toBe(false);

    let answer: (value: never) => void = () => {};
    vi.spyOn(diagramsApi, "list").mockReturnValue(new Promise((resolve) => (answer = resolve)));
    rerender({ linkedWorkspaceId: "ws-team" });
    expect(result.current.isSwitching).toBe(true);

    await act(async () => answer({ diagrams: [{ id: "d2", title: "Ours" }] } as never));
    await waitFor(() => expect(result.current.isSwitching).toBe(false));
    expect(result.current.diagrams.map((d) => d.id)).toEqual(["d2"]);
  });

  test("displayDiagrams: 'recent' sorts by updatedAt desc and caps at 10", async () => {
    const diagrams = Array.from({ length: 12 }, (_, i) => ({
      id: `d${i}`,
      title: `D${i}`,
      folderId: null,
      thumbnail: null,
      updatedAt: new Date(2026, 0, i + 1).toISOString(),
    }));
    stubAllApis({ diagrams });

    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "recent", folderId: undefined, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(result.current.displayDiagrams.length).toBe(10);
    });
    expect(result.current.displayDiagrams[0].id).toBe("d11");
  });

  test.each(["recent", "starred"] as const)(
    "a search from '%s' shows every result, in the order of the server",
    async (sidebarView) => {
      const diagrams = Array.from({ length: 12 }, (_, i) => ({
        id: `d${i}`,
        title: `D${i}`,
        folderId: null,
        thumbnail: null,
        updatedAt: new Date(2026, 0, i + 1).toISOString(),
      }));
      stubAllApis({ diagrams });
      vi.spyOn(diagramsApi, "search").mockResolvedValue({ diagrams } as never);

      const { result } = renderHook(() =>
        useDashboardData({ sidebarView, folderId: undefined, searchQuery: "d", toast }),
      );

      await waitFor(() => expect(result.current.displayDiagrams).toEqual(diagrams));
      expect(result.current.subtitle).toBe("12 results");
    },
  );

  test("displayDiagrams: 'starred' returns only starred diagrams", async () => {
    const diagrams = [
      { id: "d1", title: "One", folderId: null, thumbnail: null, starred: true },
      { id: "d2", title: "Two", folderId: null, thumbnail: null, starred: false },
      { id: "d3", title: "Three", folderId: null, thumbnail: null, starred: true },
    ];
    stubAllApis({ diagrams });

    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "starred", folderId: undefined, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(result.current.displayDiagrams.length).toBe(2);
    });
    expect(result.current.displayDiagrams.map((d) => d.id)).toEqual(["d1", "d3"]);
  });

  test("heading/subtitle reflect the active view", async () => {
    stubAllApis({ workspaces: [personal, team] });
    localStorage.setItem("drawhaus_workspace", "ws-team");

    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(result.current.heading).toBe("Team");
    });
    expect(result.current.subtitle).toBe("Team workspace");
  });

  test("heading/subtitle for search show query and pluralized result count", async () => {
    const diagrams = [
      { id: "d1", title: "One", folderId: null, thumbnail: null },
      { id: "d2", title: "Two", folderId: null, thumbnail: null },
    ];
    stubAllApis({ diagrams });

    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "foo", toast }),
    );

    await waitFor(() => {
      expect(result.current.diagrams.length).toBe(2);
    });
    expect(result.current.heading).toBe('Search: "foo"');
    expect(result.current.subtitle).toBe("2 results");
  });

  test("loadData is callable and refetches on demand", async () => {
    stubAllApis();
    const listSpy = vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [] } as never);

    const { result } = renderHook(() =>
      useDashboardData({ sidebarView: "all", folderId: undefined, searchQuery: "", toast }),
    );

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalled();
    });
    const before = listSpy.mock.calls.length;

    await act(async () => {
      await result.current.loadData();
    });

    expect(listSpy.mock.calls.length).toBeGreaterThan(before);
  });

  describe("a slow load that ends after a newer one", () => {
    type Load = { resolve: (value: unknown) => void; reject: (error: Error) => void };
    const board = (id: string) => ({ diagrams: [{ id, title: id }] });
    const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    function slow(): { promise: Promise<never>; load: Load } {
      let load!: Load;
      const promise = new Promise<never>((resolve, reject) => {
        load = { resolve: resolve as Load["resolve"], reject };
      });
      return { promise, load };
    }

    function mount(sidebarView: UseDashboardDataParams["sidebarView"], searchQuery = "") {
      localStorage.setItem("drawhaus_workspace", "ws-team");
      return renderHook((props) => useDashboardData({ ...props, folderId: undefined, toast }), {
        initialProps: { sidebarView, searchQuery } as Pick<
          UseDashboardDataParams,
          "sidebarView" | "searchQuery" | "linkedWorkspaceId"
        >,
      });
    }

    beforeEach(() => stubAllApis({ workspaces: [personal, team] }));

    test("does not replace the boards of the workspace chosen after it", async () => {
      const { promise, load } = slow();
      vi.spyOn(diagramsApi, "list").mockImplementation(((params: { workspaceId?: string }) =>
        params.workspaceId === "ws-team" ? promise : Promise.resolve(board("mine"))) as never);
      const { result, rerender } = mount("all");
      await flush();
      rerender({ sidebarView: "all", searchQuery: "", linkedWorkspaceId: "ws-personal" });
      await waitFor(() => expect(result.current.diagrams[0]?.id).toBe("mine"));

      load.resolve(board("theirs"));
      await flush();

      expect(result.current.diagrams.map((d) => d.id)).toEqual(["mine"]);
    });

    test.each(["recent", "trash"] as const)(
      "from '%s' does not replace a workspace",
      async (sidebarView) => {
        const { promise, load } = slow();
        vi.spyOn(diagramsApi, "list").mockImplementation(((params: { workspaceId?: string }) =>
          params.workspaceId ? Promise.resolve(board("team")) : promise) as never);
        const { result, rerender } = mount(sidebarView);
        await flush();
        rerender({ sidebarView: "all", searchQuery: "" });
        await flush();

        load.resolve(board("global"));
        await flush();

        expect(result.current.diagrams.map((d) => d.id)).toEqual(["team"]);
      },
    );

    test("does not replace the results of a newer search, nor report its own failure", async () => {
      const [first, second] = [slow(), slow()];
      vi.spyOn(diagramsApi, "search").mockImplementation(((query: string) => {
        if (query === "first") return first.promise;
        return query === "second" ? second.promise : Promise.resolve(board("third"));
      }) as never);
      const { result, rerender } = mount("all", "first");
      await flush();
      rerender({ sidebarView: "all", searchQuery: "second" });
      await flush();

      first.load.reject(new Error("late"));
      await flush();
      expect(result.current.loading).toBe(true);

      rerender({ sidebarView: "all", searchQuery: "third" });
      await flush();
      second.load.resolve(board("second"));
      await flush();

      expect(result.current.loading).toBe(false);
      expect(result.current.diagrams.map((d) => d.id)).toEqual(["third"]);
      expect(toast).not.toHaveBeenCalled();
    });

    test.each([
      ["Recent", ""],
      ["another search", "first"],
    ])("hides the boards of %s until the results of the search arrive", async (_, before) => {
      const { promise, load } = slow();
      vi.spyOn(diagramsApi, "list").mockResolvedValue(board("old") as never);
      vi.spyOn(diagramsApi, "search").mockImplementation(((query: string) =>
        query === "new" ? promise : Promise.resolve(board("old"))) as never);
      const { result, rerender } = mount("recent", before);
      await waitFor(() => expect(result.current.isSwitching).toBe(false));

      rerender({ sidebarView: "recent", searchQuery: "new" });
      expect(result.current.isSwitching).toBe(true);
      expect(result.current.subtitle).toBe("Searching...");

      load.resolve(board("found"));
      await flush();
      expect(result.current.isSwitching).toBe(false);
      expect(result.current.subtitle).toBe("1 result");
      expect(result.current.diagrams.map((d) => d.id)).toEqual(["found"]);
    });

    test("an action that started in another view reloads the one on screen", async () => {
      vi.spyOn(diagramsApi, "list").mockImplementation((async (params: { workspaceId: string }) =>
        board(params.workspaceId)) as never);
      const { result, rerender } = mount("all");
      await flush();
      const reloadFromTheAction = result.current.loadData;
      rerender({ sidebarView: "all", searchQuery: "", linkedWorkspaceId: "ws-personal" });
      await flush();

      await act(() => reloadFromTheAction());

      expect(result.current.diagrams.map((d) => d.id)).toEqual(["ws-personal"]);
    });
  });
});
