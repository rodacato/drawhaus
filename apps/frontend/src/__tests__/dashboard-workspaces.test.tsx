import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { Dashboard } from "@/pages/Dashboard";
import { authApi } from "@/api/auth";
import { diagramsApi } from "@/api/diagrams";
import { driveApi } from "@/api/drive";
import { foldersApi } from "@/api/folders";
import { tagsApi } from "@/api/tags";
import { workspacesApi, type Workspace } from "@/api/workspaces";
import { renderWithProviders } from "./_helpers/render";

function workspace(id: string, name: string, over: Partial<Workspace> = {}): Workspace {
  return {
    id,
    name,
    description: "",
    ownerId: "me",
    isPersonal: false,
    color: "#000000",
    icon: "",
    createdAt: "",
    updatedAt: "",
    ...over,
  };
}

const personal = workspace("p", "Personal", { isPersonal: true });
const team = workspace("t", "Team", { ownerId: "other" });
let mine: Workspace[];

const inSidebar = (name: string) => screen.queryByText(name, { selector: "nav span" });
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

beforeEach(() => {
  vi.restoreAllMocks();
  mine = [personal, team];
  localStorage.setItem("drawhaus_workspace", "t");
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me", name: "Me", role: "user" } as never);
  vi.spyOn(workspacesApi, "list").mockImplementation(async () => ({ workspaces: mine }));
  vi.spyOn(foldersApi, "list").mockResolvedValue({ folders: [] } as never);
  vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [] } as never);
  vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: [] });
});

afterEach(() => localStorage.clear());

describe("Dashboard workspaces", () => {
  test("after leaving the active workspace, the dashboard goes to Recent", async () => {
    const me = { userId: "me", role: "editor", userName: "Me", userEmail: "me@x.y", addedAt: "" };
    vi.spyOn(workspacesApi, "get").mockResolvedValue({
      workspace: team,
      role: "editor",
      members: [me],
    } as never);
    vi.spyOn(workspacesApi, "removeMember").mockImplementation((async () => {
      mine = [personal];
    }) as never);
    renderWithProviders(<Dashboard />, { route: "/?workspace=t" });

    await userEvent.click(await screen.findByTitle("Workspace settings"));
    await userEvent.click(await screen.findByRole("button", { name: "Leave" }));
    const confirmation = await screen.findByText("Leave Workspace");
    const dialog = confirmation.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]')!;
    await userEvent.click(within(dialog).getByRole("button", { name: "Leave" }));

    await waitFor(() => expect(inSidebar("Team")).toBeNull());
    await waitFor(() => expect(heading()).toBe("Recent"));
    expect(screen.queryByText("Workspace Settings")).toBeNull();
    await waitFor(() => expect(vi.mocked(diagramsApi.list).mock.lastCall).toEqual([{}]));
    expect(localStorage.getItem("drawhaus_workspace")).toBe("p");
    expect(screen.queryByText("Could not load dashboard data.")).toBeNull();
  });

  describe("when the active workspace is gone", () => {
    let answer: () => void;

    async function leaveTeam(route: string) {
      const me = { userId: "me", role: "editor", userName: "Me", userEmail: "me@x.y", addedAt: "" };
      vi.spyOn(workspacesApi, "get").mockResolvedValue({
        workspace: team,
        role: "editor",
        members: [me],
      } as never);
      vi.spyOn(workspacesApi, "removeMember").mockResolvedValue(undefined as never);
      vi.spyOn(diagramsApi, "search").mockResolvedValue({ diagrams: [] } as never);
      vi.mocked(diagramsApi.list).mockResolvedValue({
        diagrams: [{ id: "d1", title: "Mine", workspaceId: "p", folderId: null, thumbnail: null }],
      } as never);
      renderWithProviders(
        <Routes>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/board/:id" element={<p>The board</p>} />
        </Routes>,
        { route },
      );
      await userEvent.click(await screen.findByTitle("Workspace settings"));
      await userEvent.click(await screen.findByRole("button", { name: "Leave" }));
      vi.mocked(workspacesApi.list).mockReturnValue(
        new Promise((resolve) => {
          answer = () => resolve({ workspaces: [personal] });
        }),
      );
      const confirmation = await screen.findByText("Leave Workspace");
      const dialog = confirmation.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]')!;
      await userEvent.click(within(dialog).getByRole("button", { name: "Leave" }));
      await waitFor(() => expect(answer).toBeTruthy());
    }

    test.each(["workspace=t", "folderId=f"])("a search on screen stays, from %s", async (from) => {
      await leaveTeam(`/dashboard?${from}&q=fi`);
      answer();

      await waitFor(() => expect(inSidebar("Team")).toBeNull());
      await waitFor(() => expect(heading()).toBe('Search: "fi"'));
      expect(screen.getByRole<HTMLInputElement>("searchbox").value).toBe("fi");
    });

    test.each(["workspace=t", "folderId=f"])(
      "a board opened meanwhile stays, from %s",
      async (from) => {
        await leaveTeam(`/dashboard?${from}`);
        await userEvent.click(screen.getByRole("link", { name: "Mine" }));
        await act(async () => answer());

        expect(screen.getByText("The board")).toBeTruthy();
      },
    );

    test.each(["workspace=t", "folderId=f"])("another view stays, from %s", async (from) => {
      await leaveTeam(`/dashboard?${from}`);
      await userEvent.click(inSidebar("Starred")!);
      answer();

      await waitFor(() => expect(inSidebar("Team")).toBeNull());
      await waitFor(() => expect(heading()).toBe("Starred"));
    });
  });

  test("offers a new workspace whatever number there is, and shows why it was refused", async () => {
    mine = [personal, ...[1, 2, 3, 4, 5].map((n) => workspace(`w${n}`, `Team ${n}`))];
    const reason = "You reached the limit of workspaces that you can own (5).";
    vi.spyOn(workspacesApi, "create").mockRejectedValue({ response: { data: { error: reason } } });
    renderWithProviders(<Dashboard />);

    await screen.findByText("Team 5");
    await userEvent.click(screen.getByRole("button", { name: "New Workspace" }));

    expect(await screen.findByText(reason)).toBeTruthy();
  });

  test("imports from Drive into the active workspace", async () => {
    vi.spyOn(driveApi, "getStatus").mockResolvedValue({ connected: true } as never);
    vi.spyOn(driveApi, "listFiles").mockResolvedValue({
      files: [{ id: "file", name: "a.excalidraw", isFolder: false, modifiedTime: "2026-01-01" }],
      currentFolderId: "root",
    } as never);
    const importFile = vi
      .spyOn(driveApi, "importFile")
      .mockResolvedValue({ diagramId: "d", title: "a" } as never);
    renderWithProviders(<Dashboard />);

    await userEvent.click(await screen.findByText("Team", { selector: "nav span" }));
    await userEvent.click(await screen.findByRole("button", { name: /Drive/ }));
    await screen.findByText("a.excalidraw");
    await userEvent.click(screen.getAllByRole("button", { name: "Import" }).at(-1)!);

    expect(importFile).toHaveBeenCalledWith({
      fileId: "file",
      fileName: "a.excalidraw",
      workspaceId: "t",
    });
  });
});
