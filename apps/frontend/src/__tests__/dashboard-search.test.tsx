import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useNavigate } from "react-router-dom";
import { Dashboard } from "@/pages/Dashboard";
import { authApi } from "@/api/auth";
import { diagramsApi } from "@/api/diagrams";
import { foldersApi } from "@/api/folders";
import { tagsApi } from "@/api/tags";
import { workspacesApi } from "@/api/workspaces";
import { renderWithProviders } from "./_helpers/render";

const board = (id: string, title: string) => ({
  id,
  title,
  workspaceId: "p",
  folderId: null,
  thumbnail: null,
  updatedAt: "2026-06-01T00:00:00Z",
});

let navigate: ReturnType<typeof useNavigate>;
function Navigator() {
  navigate = useNavigate();
  return null;
}

const field = () => screen.getByRole<HTMLInputElement>("searchbox");
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

async function openDashboard(route = "/") {
  renderWithProviders(
    <>
      <Navigator />
      <Dashboard />
    </>,
    { route },
  );
  await screen.findByRole("searchbox");
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.setItem("drawhaus_workspace", "p");
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me", name: "Me", role: "user" } as never);
  vi.spyOn(workspacesApi, "list").mockResolvedValue({
    workspaces: [{ id: "p", name: "Personal", isPersonal: true, ownerId: "me" }],
  } as never);
  vi.spyOn(foldersApi, "list").mockResolvedValue({ folders: [] } as never);
  vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: [] });
  vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [board("d1", "Mine")] } as never);
  vi.spyOn(diagramsApi, "search").mockImplementation((async (query: string) => ({
    diagrams: query === "push" ? [board("d2", "Push")] : [],
  })) as never);
});

afterEach(() => localStorage.clear());

describe("Dashboard search field", () => {
  test("empties when the person goes to another view, and Back brings text and results", async () => {
    await openDashboard("/?q=push");
    await screen.findByText("Push");
    expect(field().value).toBe("push");

    await userEvent.click(screen.getByText("Personal", { selector: "nav span" }));
    await screen.findByText("Mine");
    expect(field().value).toBe("");

    act(() => navigate(-1));
    await screen.findByText("Push");
    expect(field().value).toBe("push");
  });

  test("drops a text that was never sent when the view changes", async () => {
    await openDashboard();
    await userEvent.type(field(), "half");
    await userEvent.click(screen.getByText("Starred", { selector: "nav span" }));
    await waitFor(() => expect(field().value).toBe(""));
  });

  test("emptying the field ends the search", async () => {
    await openDashboard("/?q=push");
    await screen.findByText("Push");
    await userEvent.clear(field());
    await screen.findByText("Mine");
    expect(heading()).toBe("Recent");
  });

  test("a search without results can be cleared, and leaves the focus in the field", async () => {
    await openDashboard("/?q=nothing");
    await userEvent.click(await screen.findByRole("button", { name: "Clear search" }));
    await screen.findByText("Mine");
    expect(field().value).toBe("");
    expect(document.activeElement).toBe(field());
  });
});
