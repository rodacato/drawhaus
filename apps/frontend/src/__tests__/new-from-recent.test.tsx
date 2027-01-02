import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { authApi } from "@/api/auth";
import { diagramsApi } from "@/api/diagrams";
import { foldersApi } from "@/api/folders";
import { tagsApi } from "@/api/tags";
import { templatesApi } from "@/api/templates";
import { workspacesApi } from "@/api/workspaces";
import { TemplatePicker } from "@/components/TemplatePicker";
import { Dashboard } from "@/pages/Dashboard";
import { renderWithProviders } from "./_helpers/render";

const workspaces = [
  { id: "p", name: "Me's workspace", isPersonal: true },
  { id: "t", name: "Team", isPersonal: false },
];
const create = vi.fn();
const saveIn = () => screen.findByLabelText<HTMLSelectElement>("Save in");
const chosen = async () => (await saveIn()).selectedOptions[0].textContent;
const newDiagram = () => screen.findByRole("button", { name: "New Diagram" });

beforeEach(() => {
  vi.restoreAllMocks();
  create.mockReset().mockResolvedValue({ diagram: { id: "new" } });
  localStorage.setItem("drawhaus_workspace", "t");
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me", name: "Me", role: "user" } as never);
  vi.spyOn(workspacesApi, "list").mockResolvedValue({ workspaces } as never);
  vi.spyOn(foldersApi, "list").mockResolvedValue({
    folders: [{ id: "f", name: "Plans", workspaceId: "t", color: null, icon: null }],
  } as never);
  vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [] } as never);
  vi.spyOn(diagramsApi, "create").mockImplementation(create as never);
  vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: [] });
  vi.spyOn(templatesApi, "list").mockResolvedValue({ templates: [] } as never);
});

afterEach(() => localStorage.clear());

describe("New Diagram from Recent", () => {
  test("an empty Recent has it, and the window says where it saves", async () => {
    renderWithProviders(<Dashboard />, { route: "/dashboard" });
    expect(await screen.findByText("No recent diagrams yet. Create your first one.")).toBeTruthy();
    await userEvent.click(await newDiagram());

    expect(await chosen()).toBe("Team");
    await userEvent.click(await screen.findByText("Blank Canvas"));
    await waitFor(() =>
      expect(create.mock.calls).toEqual([[{ title: "Untitled", workspaceId: "t" }]]),
    );
  });

  test("saves in the workspace that the person chooses, with its templates", async () => {
    renderWithProviders(<Dashboard />, { route: "/dashboard" });
    await userEvent.click(await newDiagram());
    await userEvent.selectOptions(await saveIn(), "Personal");

    await waitFor(() => expect(vi.mocked(templatesApi.list).mock.lastCall).toEqual(["p"]));
    await userEvent.click(await screen.findByText("Blank Canvas"));
    await waitFor(() => expect(create.mock.calls[0][0].workspaceId).toBe("p"));
  });

  test("waits for the workspaces, and is not in the other views of every workspace", async () => {
    let answer: (value: never) => void = () => {};
    vi.mocked(workspacesApi.list).mockReturnValue(new Promise((done) => (answer = done)));
    const { unmount } = renderWithProviders(<Dashboard />, { route: "/dashboard" });
    expect((await newDiagram()).hasAttribute("disabled")).toBe(true);
    answer({ workspaces } as never);
    await waitFor(async () => expect((await newDiagram()).hasAttribute("disabled")).toBe(false));
    unmount();

    renderWithProviders(<Dashboard />, { route: "/dashboard?view=starred" });
    await screen.findByRole("heading", { level: 1, name: "Starred" });
    expect(screen.queryByRole("button", { name: "New Diagram" })).toBeNull();
  });

  test("when the workspaces do not load it says so, and trying again brings the button back", async () => {
    vi.mocked(workspacesApi.list).mockRejectedValueOnce(new Error("offline"));
    renderWithProviders(<Dashboard />, { route: "/dashboard" });
    expect(await screen.findByText("Could not load your workspaces.")).toBeTruthy();
    expect((await newDiagram()).hasAttribute("disabled")).toBe(true);

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(async () => expect((await newDiagram()).hasAttribute("disabled")).toBe(false));
    expect(screen.queryByText("Could not load your workspaces.")).toBeNull();
  });

  test("says why when the person cannot create there", async () => {
    create.mockRejectedValue({ response: { status: 403 } });
    renderWithProviders(<Dashboard />, { route: "/dashboard" });
    await userEvent.click(await newDiagram());
    await userEvent.click(await screen.findByText("Blank Canvas"));

    expect(
      await screen.findByText(
        "Could not create the diagram. You do not have permission to do that.",
      ),
    ).toBeTruthy();
  });
});

test("a folder is named, and does not go along to another workspace", async () => {
  renderWithProviders(<Dashboard />, { route: "/dashboard?workspace=t" });
  await userEvent.click(await screen.findByTitle("New diagram in Plans"));
  expect(await screen.findByText("in the folder “Plans”")).toBeTruthy();

  await userEvent.selectOptions(await saveIn(), "Personal");
  expect(screen.queryByText("in the folder “Plans”")).toBeNull();
  await userEvent.click(await screen.findByText("Blank Canvas"));
  await waitFor(() =>
    expect(create.mock.calls).toEqual([[{ title: "Untitled", workspaceId: "p" }]]),
  );
});

test("a workspace that the person is not in any more is not where it saves", async () => {
  let answer: (value: never) => void = () => {};
  vi.mocked(workspacesApi.list).mockReturnValue(new Promise((done) => (answer = done)));
  renderWithProviders(<Dashboard />, { route: "/dashboard?workspace=t" });
  await userEvent.click((await screen.findAllByRole("button", { name: "New Diagram" }))[0]);
  answer({ workspaces: [workspaces[0]] } as never);

  expect(await chosen()).toBe("Personal");
  await userEvent.click(await screen.findByText("Blank Canvas"));
  await waitFor(() => expect(create.mock.calls[0][0].workspaceId).toBe("p"));
});

test("a folder whose name did not load is still said", async () => {
  renderWithProviders(
    <TemplatePicker
      open
      workspaceId="t"
      workspaces={workspaces}
      folder={{}}
      onClose={vi.fn()}
      onUseTemplate={vi.fn()}
      onUseBuiltIn={vi.fn()}
      onBlank={vi.fn()}
    />,
  );

  expect(await screen.findByText("in a folder")).toBeTruthy();
});
