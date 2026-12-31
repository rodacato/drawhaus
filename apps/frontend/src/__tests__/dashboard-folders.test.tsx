import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dashboard } from "@/pages/Dashboard";
import { authApi } from "@/api/auth";
import { diagramsApi } from "@/api/diagrams";
import { foldersApi, type Folder } from "@/api/folders";
import { tagsApi } from "@/api/tags";
import { workspacesApi } from "@/api/workspaces";
import { renderWithProviders } from "./_helpers/render";

const folder = (over: Partial<Folder>): Folder => ({
  id: "f1",
  ownerId: "me",
  workspaceId: "p",
  name: "Cripta",
  color: null,
  letters: null,
  icon: null,
  ...over,
});

let mine: Folder[];
let ofTheTeam: Folder[];

const board = (id: string, title: string, folderId: string | null) => ({
  id,
  title,
  folderId,
  workspaceId: "p",
  thumbnail: null,
});
const marks = (within_: HTMLElement) =>
  within(within_)
    .queryAllByTestId("folder-mark")
    .map((mark) => mark.textContent);
const cardOf = (title: string) => screen.getByText(title).closest("article")!;
const openPersonal = async () =>
  userEvent.click(await screen.findByText("Personal", { selector: "nav span" }));

beforeEach(() => {
  vi.restoreAllMocks();
  mine = [folder({})];
  ofTheTeam = [folder({ id: "f2", ownerId: "other", workspaceId: "t", name: "Mi Feria" })];
  localStorage.setItem("drawhaus_workspace", "p");
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me", name: "Me", role: "user" } as never);
  vi.spyOn(workspacesApi, "list").mockResolvedValue({
    workspaces: [{ id: "p", name: "Personal", isPersonal: true, color: "#000000", icon: "" }],
  } as never);
  vi.spyOn(foldersApi, "list").mockImplementation((async (workspaceId?: string) => ({
    folders: workspaceId ? mine : [...mine, ...ofTheTeam],
  })) as never);
  vi.spyOn(foldersApi, "update").mockImplementation(async (id, changes) => {
    mine = mine.map((f) => (f.id === id ? { ...f, ...changes } : f));
    return { folder: mine.find((f) => f.id === id)! };
  });
  vi.spyOn(diagramsApi, "list").mockResolvedValue({
    diagrams: [
      board("d1", "Rooms", "f1"),
      board("d2", "Stands", "f2"),
      board("d3", "Loose", null),
      board("d4", "Of a workspace that I left", "f-unknown"),
    ],
  } as never);
  vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: [] });
});

afterEach(() => localStorage.clear());

describe("the marks of the folders", () => {
  test.each(["grid", "list"])("Recent says which folder each board is from (%s)", async (view) => {
    localStorage.setItem("drawhaus_view", view);
    renderWithProviders(<Dashboard />);

    await screen.findByText("Rooms");
    expect(screen.getByText("Cripta")).toBeTruthy();
    expect(screen.getByText("Mi Feria")).toBeTruthy();
    expect(screen.getAllByText("No folder")).toHaveLength(1);
    expect(marks(document.body)).toEqual(["CRI", "MF"]);
  });

  test("a workspace shows them once, in the header of each folder", async () => {
    renderWithProviders(<Dashboard />);
    await openPersonal();

    await screen.findByRole("heading", { name: "Cripta" });
    expect(marks(document.body)).toEqual(["CRI"]);
    expect(marks(cardOf("Rooms"))).toEqual([]);
  });

  test("a person changes the name and the mark, and sees them", async () => {
    const update = vi.mocked(foldersApi.update);
    renderWithProviders(<Dashboard />);
    await openPersonal();

    await userEvent.click(await screen.findByRole("button", { name: "Edit Cripta" }));
    const dialog = screen.getByRole("dialog", { name: "Edit folder" });
    const name = within(dialog).getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "La Cripta");
    expect(marks(dialog)).toEqual(["LC"]);
    await userEvent.type(within(dialog).getByLabelText(/Up to 3/), "k-9xyz");
    expect(marks(dialog)).toEqual(["K9X"]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Teal" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save Changes" }));

    expect(update).toHaveBeenCalledWith("f1", {
      name: "La Cripta",
      color: "#14b8a6",
      letters: "K9X",
    });
    await screen.findByRole("heading", { name: "La Cripta" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(marks(document.body)).toEqual(["K9X"]);
  });

  test("an icon takes the place of the letters, and nothing else is sent", async () => {
    const update = vi.mocked(foldersApi.update);
    renderWithProviders(<Dashboard />);
    await openPersonal();

    await userEvent.click(await screen.findByRole("button", { name: "Edit Cripta" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Icon" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "terminal" }));
    expect(marks(dialog)).toEqual([""]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save Changes" }));

    expect(update).toHaveBeenCalledWith("f1", { icon: "terminal" });
  });

  test("the next edit starts from what was saved, also when the page could not load it", async () => {
    const update = vi.mocked(foldersApi.update);
    renderWithProviders(<Dashboard />);
    await openPersonal();
    await userEvent.click(await screen.findByRole("button", { name: "Edit Cripta" }));
    vi.mocked(tagsApi.list).mockRejectedValue(new Error("boom"));
    await userEvent.type(screen.getByLabelText("Name"), " 2");
    await userEvent.click(screen.getByRole("button", { name: "Teal" }));
    await userEvent.click(screen.getByRole("button", { name: "Icon" }));
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await screen.findByText("Could not load dashboard data.");

    await userEvent.click(screen.getByRole("button", { name: "Edit Cripta 2" }));
    expect(screen.getByRole("button", { name: "Teal" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Letters" }));
    await userEvent.type(screen.getByLabelText(/Up to 3/), "ab");
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(marks(document.body)).toEqual(["AB"]));
    expect(update.mock.calls).toEqual([
      ["f1", { name: "Cripta 2", color: "#14b8a6", icon: "box" }],
      ["f1", { letters: "AB", icon: null }],
    ]);
  });

  test("saving without a change asks nothing of the server", async () => {
    const update = vi.mocked(foldersApi.update);
    renderWithProviders(<Dashboard />);
    await openPersonal();
    await userEvent.click(await screen.findByRole("button", { name: "Edit Cripta" }));
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  test("the letters wait for a keyboard that composes them", async () => {
    renderWithProviders(<Dashboard />);
    await openPersonal();
    await userEvent.click(await screen.findByRole("button", { name: "Edit Cripta" }));
    const letters = screen.getByLabelText<HTMLInputElement>(/Up to 3/);

    fireEvent.compositionStart(letters);
    fireEvent.input(letters, { target: { value: "ni" }, isComposing: true });
    expect(letters.value).toBe("ni");
    fireEvent.input(letters, { target: { value: "你-好" }, isComposing: true });
    fireEvent.compositionEnd(letters);
    expect(letters.value).toBe("你好");
  });

  test("when it cannot be saved, the dialog stays with what the person wrote", async () => {
    vi.spyOn(foldersApi, "update").mockRejectedValue(new Error("boom"));
    renderWithProviders(<Dashboard />);
    await openPersonal();

    await userEvent.click(await screen.findByRole("button", { name: "Edit Cripta" }));
    await userEvent.type(screen.getByLabelText("Name"), " 2");
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(await screen.findByText(/Could not save the folder/)).toBeTruthy();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Cripta 2");
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Save Changes" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
  });

  test("only who made a folder can edit it", async () => {
    mine = [folder({ ownerId: "other" })];
    renderWithProviders(<Dashboard />);
    await openPersonal();

    await screen.findByRole("heading", { name: "Cripta" });
    expect(screen.queryByRole("button", { name: "Edit Cripta" })).toBeNull();
  });
});
