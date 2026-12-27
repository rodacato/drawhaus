import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { DiagramCard } from "@/components/DiagramCard";
import { foldersApi } from "@/api/folders";

const workspaces = [
  { id: "p", name: "Mine", isPersonal: true },
  { id: "a", name: "Alpha", isPersonal: false },
  { id: "b", name: "Beta", isPersonal: false },
];
const onMove = vi.fn();

async function openMoveMenu(diagram: { workspaceId: string; folderId?: string }) {
  const noop = vi.fn();
  render(
    <MemoryRouter>
      <DiagramCard
        diagram={{ id: "d", title: "Board", folderId: null, thumbnail: null, ...diagram }}
        folders={[{ id: "fa", name: "Folder of Alpha" }]}
        allTags={[]}
        workspaces={workspaces}
        activeWorkspaceId="a"
        onMove={onMove}
        onDelete={noop}
        onDuplicate={noop}
        onToggleStar={noop}
        onShare={noop}
        onEmbed={noop}
        onRename={noop}
        onToggleTag={noop}
        onCreateTag={noop}
        onDeleteTag={noop}
      />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByTitle("More actions"));
  await userEvent.click(screen.getByRole("button", { name: "Move" }));
}

const targets = () =>
  ["Unfiled", "Folder of Alpha", "Folder of Beta", "Personal", "Alpha", "Beta"].filter((name) =>
    screen.queryByRole("button", { name }),
  );

describe("the move menu of a card", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    onMove.mockReset();
  });

  test("in the active workspace, offers its folders and the other workspaces", async () => {
    const list = vi.spyOn(foldersApi, "list");
    await openMoveMenu({ workspaceId: "a" });

    expect(targets()).toEqual(["Folder of Alpha", "Personal", "Beta"]);
    expect(list).not.toHaveBeenCalled();
  });

  test("of a board of another workspace, offers the folders of that one", async () => {
    const list = vi
      .spyOn(foldersApi, "list")
      .mockResolvedValue({ folders: [{ id: "fb", name: "Folder of Beta" }] } as never);
    await openMoveMenu({ workspaceId: "b" });

    await userEvent.click(await screen.findByRole("button", { name: "Folder of Beta" }));
    expect(list.mock.calls).toEqual([["b"]]);
    expect(onMove).toHaveBeenCalledWith("d", "fb");
  });

  test("never offers the workspace where the board is", async () => {
    vi.spyOn(foldersApi, "list").mockResolvedValue({ folders: [] } as never);
    await openMoveMenu({ workspaceId: "b", folderId: "fb" });

    expect(targets()).toEqual(["Unfiled", "Personal", "Alpha"]);
  });

  test("offers only the workspaces for a board in one that the person left", async () => {
    const list = vi.spyOn(foldersApi, "list");
    await openMoveMenu({ workspaceId: "left" });

    expect(targets()).toEqual(["Personal", "Alpha", "Beta"]);
    expect(list).not.toHaveBeenCalled();
  });

  test("says when the folders could not load", async () => {
    vi.spyOn(foldersApi, "list").mockRejectedValue(new Error("boom"));
    await openMoveMenu({ workspaceId: "b" });

    expect(await screen.findByText("Could not load the folders.")).toBeTruthy();
    expect(targets()).toEqual(["Personal", "Alpha"]);
  });
});
