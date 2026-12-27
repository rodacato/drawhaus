import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SnapshotPreview } from "@/components/board-sidebar/SnapshotPreview";
import { ToastProvider } from "@/components/Toast";
import { diagramsApi } from "@/api/diagrams";

const tab = { location: { href: "" }, close: vi.fn() };
const copy = { title: "First (copy)", elements: [] };

async function openAsNewDiagram(workspaceId: string | null) {
  render(
    <ToastProvider>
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
        workspaceId={workspaceId}
        filesOf={async () => ({})}
        canEdit
        onClose={vi.fn()}
        onRestore={vi.fn()}
        onRename={vi.fn()}
      />
    </ToastProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Open as new diagram" }));
}

describe("Open as new diagram", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    tab.location.href = "";
    vi.spyOn(window, "open").mockReturnValue(tab as never);
  });

  test("creates it in the workspace of the board", async () => {
    const create = vi.spyOn(diagramsApi, "create").mockResolvedValue({
      diagram: { id: "new" },
    } as never);
    await openAsNewDiagram("team");

    await waitFor(() => expect(tab.location.href).toBe("/board/new"));
    expect(create.mock.calls).toEqual([[{ ...copy, workspaceId: "team" }]]);
  });

  test("creates it in the personal one when the person is not in that workspace", async () => {
    const create = vi
      .spyOn(diagramsApi, "create")
      .mockRejectedValueOnce({ response: { status: 403 } })
      .mockResolvedValueOnce({ diagram: { id: "new" } } as never);
    await openAsNewDiagram("team");

    await waitFor(() => expect(tab.location.href).toBe("/board/new"));
    expect(create.mock.calls[1]).toEqual([copy]);
  });

  test("does not try again after another failure", async () => {
    const create = vi.spyOn(diagramsApi, "create").mockRejectedValue({ response: { status: 500 } });
    await openAsNewDiagram("team");

    expect(await screen.findByText("Could not create the diagram.")).toBeTruthy();
    expect(create).toHaveBeenCalledTimes(1);
  });
});
