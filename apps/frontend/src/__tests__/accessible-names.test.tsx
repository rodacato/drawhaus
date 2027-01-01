import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { adminApi } from "@/api/admin";
import { authApi } from "@/api/auth";
import { templatesApi } from "@/api/templates";
import { DiagramGrid, type DiagramActions } from "@/components/dashboard/DiagramGrid";
import { SnapshotPreview } from "@/components/board-sidebar/SnapshotPreview";
import { TemplatePicker } from "@/components/TemplatePicker";
import { AdminUsers } from "@/pages/AdminUsers";
import { renderWithProviders } from "./_helpers/render";

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me", role: "admin" } as never);
});

describe("the link of a board", () => {
  const onRename = vi.fn();
  const actions = { onRename } as unknown as DiagramActions;

  function renderBoard(viewMode: "grid" | "list", thumbnail: string | null) {
    const board = { id: "d1", title: "Payments", workspaceId: "w", folderId: null, thumbnail };
    renderWithProviders(
      <DiagramGrid {...actions} diagrams={[board]} folders={[]} allTags={[]} viewMode={viewMode} />,
    );
  }

  test.each([
    ["list", null],
    ["list", "data:image/png;base64,AA=="],
    ["grid", null],
    ["grid", "data:image/png;base64,AA=="],
  ] as const)("is only one and has its title, in the %s with thumbnail %s", (view, thumbnail) => {
    renderBoard(view, thumbnail);

    const link = screen.getByRole("link");
    expect(link).toBe(screen.getByRole("link", { name: "Payments" }));
    expect(link.getAttribute("href")).toBe("/board/d1");
  });

  test("in the list, the keyboard stops once in it, and the pencil renames", async () => {
    renderBoard("list", null);

    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Payments" }));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Star" }));

    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    await userEvent.clear(screen.getByRole("textbox"));
    await userEvent.type(screen.getByRole("textbox"), "Billing{Enter}");
    expect(onRename).toHaveBeenCalledWith("d1", "Billing");
  });
});

describe("the button that closes a dialog", () => {
  test("in New Diagram", async () => {
    vi.spyOn(templatesApi, "list").mockResolvedValue({ templates: [] } as never);
    const onClose = vi.fn();
    renderWithProviders(
      <TemplatePicker
        open
        workspaceId="w"
        onClose={onClose}
        onUseTemplate={vi.fn()}
        onUseBuiltIn={vi.fn()}
        onBlank={vi.fn()}
      />,
    );

    await userEvent.click(await screen.findByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("in the preview of a version", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <SnapshotPreview
        snapshot={{
          id: "s1",
          diagramId: "d1",
          createdBy: null,
          createdByName: null,
          activeUsers: 1,
          trigger: "manual",
          name: "First",
          createdAt: "2026-01-01T00:00:00Z",
          elements: [],
          appState: {},
        }}
        workspaceId="w"
        filesOf={async () => ({})}
        canEdit
        onClose={onClose}
        onRestore={vi.fn()}
        onRename={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("in Invite User", async () => {
    vi.spyOn(adminApi, "listUsers").mockResolvedValue({ users: [] } as never);
    renderWithProviders(<AdminUsers />);

    await userEvent.click(await screen.findByRole("button", { name: "Invite User" }));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
