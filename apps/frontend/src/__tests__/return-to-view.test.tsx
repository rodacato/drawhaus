import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Dashboard } from "@/pages/Dashboard";
import { BoardSidebar } from "@/components/BoardSidebar";
import { authApi } from "@/api/auth";
import { diagramsApi } from "@/api/diagrams";
import { foldersApi } from "@/api/folders";
import { tagsApi } from "@/api/tags";
import { workspacesApi } from "@/api/workspaces";
import { renderWithProviders } from "./_helpers/render";

const board = (id: string, title: string) => ({
  id,
  title,
  workspaceId: "t",
  folderId: null,
  thumbnail: null,
  starred: true,
  updatedAt: "2026-06-01T00:00:00Z",
});

let saveState = "saved";
const save = vi.fn(async () => true);
let goBack: () => void;
let url: string;

function Spy() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  goBack = () => navigate(-1);
  url = pathname + search;
  return null;
}

/** The real sidebar of the editor, without the canvas. */
function BoardStub() {
  return (
    <BoardSidebar
      {...({} as Parameters<typeof BoardSidebar>[0])}
      diagramId="d1"
      excalidrawApiRef={{ current: null }}
      activePanel={null}
      onActivePanelChange={() => {}}
      presenceUsers={[]}
      canEdit
      saveState={saveState}
      onBeforeLeave={save}
      workspaceId="t"
    />
  );
}

function open(route: string) {
  renderWithProviders(
    <>
      <Spy />
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/board/:id" element={<BoardStub />} />
      </Routes>
    </>,
    { route },
  );
}

const heading = () => screen.findByRole("heading", { level: 1 });
const inSidebar = (name: string) => screen.findByText(name, { selector: "nav span" });
const openBoard = async (title: string) =>
  userEvent.click(await screen.findByRole("link", { name: title }));
const back = (label: string) => screen.findByRole("button", { name: `Back to ${label}` });

beforeEach(() => {
  vi.restoreAllMocks();
  saveState = "saved";
  save.mockReset().mockResolvedValue(true);
  localStorage.setItem("drawhaus_workspace", "p");
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me", name: "Me", role: "user" } as never);
  vi.spyOn(workspacesApi, "list").mockResolvedValue({
    workspaces: [
      { id: "p", name: "Personal", isPersonal: true, ownerId: "me" },
      { id: "t", name: "Team", isPersonal: false, ownerId: "me" },
    ],
  } as never);
  vi.spyOn(foldersApi, "list").mockResolvedValue({ folders: [] } as never);
  vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: [] });
  const diagrams = [board("d1", "First"), board("d2", "Second")];
  vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams } as never);
  vi.spyOn(diagramsApi, "search").mockResolvedValue({ diagrams } as never);
});

afterEach(() => localStorage.clear());

describe("leaving a board", () => {
  test("two boards in a row lead back to their workspace, each one", async () => {
    open("/dashboard");
    await userEvent.click(await inSidebar("Team"));

    for (const title of ["First", "Second"]) {
      await waitFor(async () => expect((await heading()).textContent).toBe("Team"));
      await openBoard(title);
      await userEvent.click(await back("the workspace"));
    }

    expect((await heading()).textContent).toBe("Team");
    expect(url).toBe("/dashboard?workspace=t");
  });

  test.each([
    ["/dashboard", "Recent", "Recent"],
    ["/dashboard?view=starred", "Starred", "Starred"],
    ["/dashboard?workspace=t&q=fi", 'the search "fi"', 'Search: "fi"'],
  ])("from %s it says where it goes, and goes there", async (route, label, title) => {
    open(route);
    await openBoard("First");
    await userEvent.click(await back(label));

    expect((await heading()).textContent).toBe(title);
    expect(url).toBe(route);
  });

  test("the Back button of the browser keeps the workspace too", async () => {
    open("/dashboard");
    await userEvent.click(await inSidebar("Team"));
    await openBoard("First");
    await back("the workspace");

    act(() => goBack());

    expect((await heading()).textContent).toBe("Team");
  });

  test("the logo still goes to Recent", async () => {
    open("/dashboard?workspace=t");
    await openBoard("First");
    await userEvent.click(await screen.findByTitle("Go to Dashboard"));

    expect((await heading()).textContent).toBe("Recent");
  });

  test("a board opened from a link goes back to its workspace", async () => {
    open("/board/d1");
    await userEvent.click(await back("the workspace"));

    expect((await heading()).textContent).toBe("Team");
  });

  test("a board of a workspace that the person left goes back to Recent, which has it", async () => {
    vi.spyOn(workspacesApi, "list").mockResolvedValue({
      workspaces: [{ id: "p", name: "Personal", isPersonal: true, ownerId: "me" }],
    } as never);
    open("/board/d1");
    await userEvent.click(await back("the workspace"));

    expect((await heading()).textContent).toBe("Recent");
    expect(await screen.findByRole("link", { name: "First" })).toBeTruthy();
  });

  test("a second click while the board saves does not change where it goes", async () => {
    let saved: (value: boolean) => void = () => {};
    save.mockReturnValue(new Promise((done) => (saved = done)));
    open("/dashboard?view=starred");
    await openBoard("First");
    await userEvent.click(await back("Starred"));
    await userEvent.click(screen.getByTitle("Go to Dashboard"));
    await act(async () => saved(true));

    expect((await heading()).textContent).toBe("Starred");
    expect(save).toHaveBeenCalledTimes(1);
  });

  test("with unsaved changes it asks first, and then goes to the same place", async () => {
    saveState = "pending";
    open("/dashboard?view=starred");
    await openBoard("First");
    await userEvent.click(await back("Starred"));

    const dialog = await screen.findByRole("dialog");
    expect(url).toBe("/board/d1");
    await userEvent.click(within(dialog).getByRole("button", { name: "Leave" }));

    expect((await heading()).textContent).toBe("Starred");
    expect(save).toHaveBeenCalledTimes(1);
  });
});

test("ending a search goes back to the view where it started", async () => {
  open("/dashboard?workspace=t");
  await userEvent.type(await screen.findByRole("searchbox"), "fi{Enter}");
  await waitFor(async () => expect((await heading()).textContent).toBe('Search: "fi"'));
  expect(url).toBe("/dashboard?workspace=t&q=fi");

  await userEvent.clear(screen.getByRole("searchbox"));

  await waitFor(async () => expect((await heading()).textContent).toBe("Team"));
  expect(url).toBe("/dashboard?workspace=t");
});
