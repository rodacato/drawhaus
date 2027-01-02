import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDiagramActions } from "../lib/hooks/useDiagramActions";
import { diagramsApi } from "../api/diagrams";
import { foldersApi } from "../api/folders";
import { templatesApi } from "../api/templates";
import { shareApi } from "../api/share";
import type { Diagram } from "../lib/hooks/useDashboardData";

type SetupOpts = {
  diagrams?: Diagram[];
  folderId?: string | null;
  activeWorkspaceId?: string | null;
  everyWorkspace?: { id: string }[] | null;
  confirmAnswer?: boolean;
};

function setup(opts: SetupOpts = {}) {
  let diagrams = opts.diagrams ?? [];
  const navigate = vi.fn();
  const toast = vi.fn();
  const confirm = vi.fn().mockResolvedValue(opts.confirmAnswer ?? true);
  const loadData = vi.fn();
  const setDiagrams = vi.fn((updater: Diagram[] | ((prev: Diagram[]) => Diagram[])) => {
    diagrams = typeof updater === "function" ? updater(diagrams) : updater;
  });

  const { result } = renderHook(() =>
    useDiagramActions({
      navigate,
      toast,
      confirm,
      loadData,
      showFolder: vi.fn(),
      setDiagrams: setDiagrams as unknown as React.Dispatch<React.SetStateAction<Diagram[]>>,
      diagrams,
      folderId: opts.folderId ?? null,
      activeWorkspaceId: opts.activeWorkspaceId ?? "ws-1",
      everyWorkspace: opts.everyWorkspace,
    }),
  );

  return { result, navigate, toast, confirm, loadData, setDiagrams, getDiagrams: () => diagrams };
}

describe("useDiagramActions", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe("createBlankDiagram", () => {
    test("navigates to /board/:id on success and clears template picker", async () => {
      vi.spyOn(diagramsApi, "create").mockResolvedValue({ diagram: { id: "new-1" } } as never);
      const { result, navigate } = setup();

      act(() => result.current.openTemplatePicker("f1"));
      expect(result.current.templatePickerOpen).toBe(true);

      await act(async () => {
        await result.current.createBlankDiagram();
      });

      expect(navigate).toHaveBeenCalledWith("/board/new-1");
      expect(result.current.templatePickerOpen).toBe(false);
    });

    test("toasts info + loadData when response is missing id", async () => {
      vi.spyOn(diagramsApi, "create").mockResolvedValue({ diagram: {} } as never);
      const { result, toast, loadData } = setup();

      await act(async () => {
        await result.current.createBlankDiagram();
      });

      expect(toast).toHaveBeenCalledWith("Diagram created, but missing id.", "info");
      expect(loadData).toHaveBeenCalled();
    });

    test("toasts error on API failure", async () => {
      vi.spyOn(diagramsApi, "create").mockRejectedValue(new Error("boom"));
      const { result, toast } = setup();

      await act(async () => {
        await result.current.createBlankDiagram();
      });

      expect(toast).toHaveBeenCalledWith(
        "Could not create the diagram. Check your connection and try again.",
        "error",
      );
    });
  });

  describe("where a new diagram is saved", () => {
    test.each([
      { everyWorkspace: null, place: { workspaceId: "ws-1", folderId: "f1" } },
      { everyWorkspace: [{ id: "ws-1" }], place: { workspaceId: "ws-1", folderId: "f1" } },
      { everyWorkspace: [{ id: "other" }], place: { workspaceId: "ws-1", folderId: null } },
    ])("with the list $everyWorkspace", ({ everyWorkspace, place }) => {
      const { result } = setup({ everyWorkspace });
      act(() => result.current.openTemplatePicker("f1"));

      expect(result.current.newDiagramPlace).toEqual(place);
    });
  });

  describe("createFromBuiltIn", () => {
    test("forwards template elements + appState and navigates on success", async () => {
      const createSpy = vi
        .spyOn(diagramsApi, "create")
        .mockResolvedValue({ diagram: { id: "x" } } as never);
      const { result, navigate } = setup({ folderId: "f1", activeWorkspaceId: "ws-9" });

      await act(async () => {
        await result.current.createFromBuiltIn({
          name: "Flow",
          elements: [1, 2],
          appState: { a: 1 },
        });
      });

      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Flow",
          folderId: "f1",
          workspaceId: "ws-9",
          elements: [1, 2],
          appState: { a: 1 },
        }),
      );
      expect(navigate).toHaveBeenCalledWith("/board/x");
    });

    test("toasts error on API failure", async () => {
      vi.spyOn(diagramsApi, "create").mockRejectedValue(new Error("boom"));
      const { result, toast } = setup();
      await act(async () => {
        await result.current.createFromBuiltIn({ name: "X", elements: [], appState: {} });
      });
      expect(toast).toHaveBeenCalledWith(
        "Could not create the diagram. Check your connection and try again.",
        "error",
      );
    });
  });

  describe("createFromTemplate", () => {
    test("calls templatesApi.use with title + folder + workspace and navigates", async () => {
      const useSpy = vi
        .spyOn(templatesApi, "use")
        .mockResolvedValue({ diagram: { id: "tpl-1", title: "T" } });
      const { result, navigate } = setup({ folderId: "f1", activeWorkspaceId: "ws-9" });

      await act(async () => {
        await result.current.createFromTemplate("tpl", "T");
      });

      expect(useSpy).toHaveBeenCalledWith("tpl", {
        title: "T",
        folderId: "f1",
        workspaceId: "ws-9",
      });
      expect(navigate).toHaveBeenCalledWith("/board/tpl-1");
    });

    test("toasts error on failure", async () => {
      vi.spyOn(templatesApi, "use").mockRejectedValue(new Error("boom"));
      const { result, toast } = setup();
      await act(async () => {
        await result.current.createFromTemplate("tpl", "T");
      });
      expect(toast).toHaveBeenCalledWith(
        "Could not create the diagram. Check your connection and try again.",
        "error",
      );
    });
  });

  describe("deleteDiagram", () => {
    test("does nothing when confirm returns false", async () => {
      const deleteSpy = vi.spyOn(diagramsApi, "delete").mockResolvedValue({} as never);
      const { result, loadData } = setup({ confirmAnswer: false });

      await act(async () => {
        await result.current.diagramActions.onDelete("d1", "Title");
      });

      expect(deleteSpy).not.toHaveBeenCalled();
      expect(loadData).not.toHaveBeenCalled();
    });

    test("happy path: deletes, toasts and reloads", async () => {
      vi.spyOn(diagramsApi, "delete").mockResolvedValue({} as never);
      const { result, toast, loadData } = setup();

      await act(async () => {
        await result.current.diagramActions.onDelete("d1", "Title");
      });

      expect(toast).toHaveBeenCalledWith("Diagram moved to the trash");
      expect(loadData).toHaveBeenCalled();
    });

    test("toasts error on failure", async () => {
      vi.spyOn(diagramsApi, "delete").mockRejectedValue(new Error("boom"));
      const { result, toast } = setup();

      await act(async () => {
        await result.current.diagramActions.onDelete("d1", "Title");
      });

      expect(toast).toHaveBeenCalledWith("Failed to delete diagram.", "error");
    });
  });

  describe("duplicateDiagram", () => {
    test("navigates to duplicated diagram", async () => {
      vi.spyOn(diagramsApi, "duplicate").mockResolvedValue({ diagram: { id: "dup-1" } } as never);
      const { result, navigate } = setup();

      await act(async () => {
        await result.current.diagramActions.onDuplicate("d1");
      });

      expect(navigate).toHaveBeenCalledWith("/board/dup-1");
    });

    test("falls back to loadData when id missing", async () => {
      vi.spyOn(diagramsApi, "duplicate").mockResolvedValue({ diagram: {} } as never);
      const { result, loadData, navigate } = setup();

      await act(async () => {
        await result.current.diagramActions.onDuplicate("d1");
      });

      expect(navigate).not.toHaveBeenCalled();
      expect(loadData).toHaveBeenCalled();
    });
  });

  describe("toggleStar", () => {
    test("optimistically updates the matching diagram", async () => {
      vi.spyOn(diagramsApi, "toggleStar").mockResolvedValue({} as never);
      const diagrams: Diagram[] = [
        {
          id: "d1",
          title: "A",
          workspaceId: "ws-1",
          folderId: null,
          thumbnail: null,
          starred: false,
        },
        {
          id: "d2",
          title: "B",
          workspaceId: "ws-1",
          folderId: null,
          thumbnail: null,
          starred: false,
        },
      ];
      const { result, getDiagrams } = setup({ diagrams });

      await act(async () => {
        await result.current.diagramActions.onToggleStar("d1", true);
      });

      expect(getDiagrams().find((d) => d.id === "d1")?.starred).toBe(true);
      expect(getDiagrams().find((d) => d.id === "d2")?.starred).toBe(false);
    });
  });

  describe("renameDiagram", () => {
    test("trims title and updates state", async () => {
      const updateSpy = vi.spyOn(diagramsApi, "update").mockResolvedValue({} as never);
      const diagrams: Diagram[] = [
        { id: "d1", title: "Old", workspaceId: "ws-1", folderId: null, thumbnail: null },
      ];
      const { result, getDiagrams } = setup({ diagrams });

      await act(async () => {
        await result.current.diagramActions.onRename("d1", "  New  ");
      });

      expect(updateSpy).toHaveBeenCalledWith("d1", { title: "New" });
      expect(getDiagrams()[0].title).toBe("New");
    });

    test("no-ops on whitespace-only title", async () => {
      const updateSpy = vi.spyOn(diagramsApi, "update").mockResolvedValue({} as never);
      const { result } = setup();
      await act(async () => {
        await result.current.diagramActions.onRename("d1", "   ");
      });
      expect(updateSpy).not.toHaveBeenCalled();
    });
  });

  describe("embedDiagram", () => {
    const writeText = vi.fn();

    beforeEach(() => {
      writeText.mockReset().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    });

    async function embed() {
      const { result, toast } = setup();
      await act(async () => {
        await result.current.diagramActions.onEmbed("d1");
      });
      return toast;
    }

    test("creates a link when none is live, whatever this browser copied before", async () => {
      localStorage.setItem("drawhaus_share_d1_viewer", "http://localhost/share/deleted-tok");
      vi.spyOn(shareApi, "list").mockResolvedValue({
        links: [
          { token: "expired-tok", role: "viewer", expiresAt: "2020-01-01T00:00:00Z", isMine: true },
        ],
      } as never);
      const createSpy = vi
        .spyOn(shareApi, "create")
        .mockResolvedValue({ shareLink: { token: "tok-1" } } as never);

      const toast = await embed();

      expect(createSpy).toHaveBeenCalledWith("d1", "viewer", undefined);
      expect(writeText.mock.calls[0][0]).toContain("/embed/tok-1");
      expect(toast.mock.calls).toEqual([["Embed code copied!"]]);
    });

    test("reuses the live link of the server", async () => {
      vi.spyOn(shareApi, "list").mockResolvedValue({
        links: [{ token: "live-tok", role: "viewer", expiresAt: null, isMine: true }],
      } as never);
      const createSpy = vi.spyOn(shareApi, "create");

      await embed();

      expect(createSpy).not.toHaveBeenCalled();
      expect(writeText.mock.calls[0][0]).toContain("/embed/live-tok");
    });

    test("does not reuse a link that will expire", async () => {
      vi.spyOn(shareApi, "list").mockResolvedValue({
        links: [
          { token: "one-day", role: "viewer", expiresAt: "2999-01-01T00:00:00Z", isMine: true },
        ],
      } as never);
      vi.spyOn(shareApi, "create").mockResolvedValue({ shareLink: { token: "lasts" } } as never);

      await embed();

      expect(writeText.mock.calls[0][0]).toContain("/embed/lasts");
    });

    test("asks to copy in the click itself, before the link is ready", async () => {
      const write = vi.fn(async ([item]: { data: Record<string, Promise<Blob>> }[]) => {
        await item.data["text/plain"];
      });
      class FakeClipboardItem {
        constructor(readonly data: Record<string, Promise<Blob>>) {}
      }
      vi.stubGlobal("ClipboardItem", FakeClipboardItem);
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { write } });
      let answer = (_: unknown) => {};
      vi.spyOn(shareApi, "list").mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }) as never,
      );
      const { result, toast } = setup();

      const done = result.current.diagramActions.onEmbed("d1");
      expect(write).toHaveBeenCalledTimes(1);
      answer({ links: [{ token: "live-tok", role: "viewer", expiresAt: null, isMine: true }] });
      await act(async () => {
        await done;
      });

      const copied = await write.mock.calls[0][0][0].data["text/plain"];
      expect(await copied.text()).toContain("/embed/live-tok");
      expect(toast.mock.calls).toEqual([["Embed code copied!"]]);
      vi.unstubAllGlobals();
    });

    test("says why when there is no link to copy", async () => {
      const reason = "Maximum of 20 share links per diagram reached. Delete unused links first.";
      vi.spyOn(shareApi, "list").mockResolvedValue({ links: [] } as never);
      vi.spyOn(shareApi, "create").mockRejectedValue({
        response: { status: 409, data: { error: reason } },
      });

      const toast = await embed();

      expect(writeText).not.toHaveBeenCalled();
      expect(toast.mock.calls).toEqual([[`Could not create the embed link. ${reason}`, "error"]]);
    });

    test("does not say that it copied when the browser refused", async () => {
      vi.spyOn(shareApi, "list").mockResolvedValue({
        links: [{ token: "live-tok", role: "viewer", expiresAt: null, isMine: true }],
      } as never);
      writeText.mockRejectedValue(new Error("NotAllowedError"));

      const toast = await embed();

      expect(toast.mock.calls).toEqual([
        [expect.stringContaining("Could not copy the embed code."), "error"],
      ]);
    });
  });

  describe("an action that the server refuses", () => {
    const board: Diagram = {
      id: "d1",
      title: "Old",
      workspaceId: "ws-1",
      folderId: null,
      thumbnail: null,
      starred: false,
    };
    type Actions = ReturnType<typeof useDiagramActions>;

    test.each<[string, () => void, (a: Actions) => Promise<unknown>, string]>([
      [
        "move",
        () => vi.spyOn(diagramsApi, "move").mockRejectedValue({ response: { status: 403 } }),
        (a) => a.diagramActions.onMove("d1", null, "ws-2"),
        "Could not move the diagram.",
      ],
      [
        "star",
        () => vi.spyOn(diagramsApi, "toggleStar").mockRejectedValue({ response: { status: 403 } }),
        (a) => a.diagramActions.onToggleStar("d1", true),
        "Could not star the diagram.",
      ],
      [
        "rename",
        () => vi.spyOn(diagramsApi, "update").mockRejectedValue({ response: { status: 403 } }),
        (a) => a.diagramActions.onRename("d1", "New"),
        "Could not rename the diagram.",
      ],
      [
        "new folder",
        () => vi.spyOn(foldersApi, "create").mockRejectedValue({ response: { status: 403 } }),
        (a) => a.createFolder("Inbox"),
        "Could not create the folder.",
      ],
    ])("a failed %s says so and changes nothing", async (_name, refuse, run, message) => {
      refuse();
      const { result, toast, loadData, getDiagrams } = setup({ diagrams: [board] });

      await act(async () => {
        await run(result.current);
      });

      expect(toast.mock.calls).toEqual([
        [`${message} You do not have permission to do that.`, "error"],
      ]);
      expect(getDiagrams()).toEqual([board]);
      expect(loadData).not.toHaveBeenCalled();
    });
  });

  describe("saveAsTemplate", () => {
    test("saves a personal template, shared with no workspace, and says so", async () => {
      vi.spyOn(diagramsApi, "get").mockResolvedValue({
        diagram: { id: "d1", elements: [1], appState: { a: 1 }, thumbnail: "thumb" },
      } as never);
      const createSpy = vi.spyOn(templatesApi, "create").mockResolvedValue({} as never);
      const { result, toast } = setup({ activeWorkspaceId: "ws-9" });

      await act(async () => {
        await result.current.diagramActions.onSaveAsTemplate("d1", "My Diagram");
      });

      expect(createSpy.mock.calls).toEqual([
        [
          {
            title: "My Diagram Template",
            elements: [1],
            appState: { a: 1 },
            thumbnail: "thumb",
          },
        ],
      ]);
      expect(toast).toHaveBeenCalledWith("Saved to your templates");
    });

    test("toasts error on failure", async () => {
      vi.spyOn(diagramsApi, "get").mockRejectedValue(new Error("boom"));
      const { result, toast } = setup();
      await act(async () => {
        await result.current.diagramActions.onSaveAsTemplate("d1", "X");
      });
      expect(toast).toHaveBeenCalledWith("Could not save template.", "error");
    });
  });

  describe("createFolder + deleteFolder", () => {
    test("createFolder: no-op on empty name", async () => {
      const createSpy = vi.spyOn(foldersApi, "create");
      const { result, loadData } = setup();
      await act(async () => {
        await result.current.createFolder("   ");
      });
      expect(createSpy).not.toHaveBeenCalled();
      expect(loadData).not.toHaveBeenCalled();
    });

    test("createFolder: happy path trims and reloads", async () => {
      const createSpy = vi.spyOn(foldersApi, "create").mockResolvedValue({} as never);
      const { result, loadData } = setup({ activeWorkspaceId: "ws-9" });
      await act(async () => {
        await result.current.createFolder("  Inbox  ");
      });
      expect(createSpy).toHaveBeenCalledWith("Inbox", "ws-9");
      expect(loadData).toHaveBeenCalled();
    });

    test("deleteFolder: refuses when folder still contains diagrams", async () => {
      const deleteSpy = vi.spyOn(foldersApi, "delete");
      const diagrams: Diagram[] = [
        { id: "d1", title: "X", workspaceId: "ws-1", folderId: "f1", thumbnail: null },
      ];
      const { result, toast } = setup({ diagrams });
      const onLeaveFolder = vi.fn();

      await act(async () => {
        await result.current.deleteFolder("f1", onLeaveFolder);
      });

      expect(deleteSpy).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(
        "Cannot delete this folder because it still contains diagrams. Move or delete them first.",
        "error",
      );
    });

    test("deleteFolder: happy path leaves the folder when it is open, toasts and reloads", async () => {
      vi.spyOn(foldersApi, "delete").mockResolvedValue({} as never);
      const { result, toast, loadData } = setup({ folderId: "f1" });
      const onLeaveFolder = vi.fn();

      await act(async () => {
        await result.current.deleteFolder("f1", onLeaveFolder);
      });

      expect(onLeaveFolder).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith("Folder deleted");
      expect(loadData).toHaveBeenCalled();
    });

    test("deleteFolder: respects user cancel", async () => {
      const deleteSpy = vi.spyOn(foldersApi, "delete");
      const { result } = setup({ confirmAnswer: false });
      await act(async () => {
        await result.current.deleteFolder("f1", vi.fn());
      });
      expect(deleteSpy).not.toHaveBeenCalled();
    });
  });

  describe("handleImport", () => {
    function makeEvent(file: File | null): React.ChangeEvent<HTMLInputElement> {
      const files = file ? ([file] as unknown as FileList) : (null as unknown as FileList);
      const target = { files, value: "x" } as unknown as HTMLInputElement;
      return { target } as React.ChangeEvent<HTMLInputElement>;
    }

    test("no-op when no file selected", async () => {
      const createSpy = vi.spyOn(diagramsApi, "create");
      const { result } = setup();
      await act(async () => {
        await result.current.handleImport(makeEvent(null));
      });
      expect(createSpy).not.toHaveBeenCalled();
    });

    test("toasts error on invalid excalidraw file shape", async () => {
      const file = new File(['{"type":"not-excalidraw"}'], "bad.excalidraw", {
        type: "application/json",
      });
      const { result, toast } = setup();
      await act(async () => {
        await result.current.handleImport(makeEvent(file));
      });
      expect(toast).toHaveBeenCalledWith("Invalid .excalidraw file.", "error");
    });

    test("happy path: creates diagram from file and navigates", async () => {
      const file = new File(['{"type":"excalidraw","elements":[1,2]}'], "My Drawing.excalidraw", {
        type: "application/json",
      });
      const createSpy = vi
        .spyOn(diagramsApi, "create")
        .mockResolvedValue({ diagram: { id: "imp-1" } } as never);
      const { result, navigate } = setup();

      await act(async () => {
        await result.current.handleImport(makeEvent(file));
      });

      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({ title: "My Drawing", elements: [1, 2] }),
      );
      expect(navigate).toHaveBeenCalledWith("/board/imp-1");
    });
  });
});
