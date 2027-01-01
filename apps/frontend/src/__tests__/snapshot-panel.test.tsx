import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SnapshotPanel } from "../components/board-sidebar/SnapshotPanel";
import { ConfirmProvider } from "../components/ConfirmDialog";
import { ToastProvider } from "../components/Toast";
import { snapshotsApi, type SnapshotMeta } from "../api/snapshots";

function makeMeta(over: Partial<SnapshotMeta> = {}): SnapshotMeta {
  return {
    id: "s1",
    diagramId: "d1",
    createdBy: "u1",
    createdByName: "Ana",
    activeUsers: 1,
    trigger: "manual",
    name: "Release",
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function renderPanel() {
  const excalidrawApiRef = { current: null } as React.RefObject<never>;
  render(
    <ToastProvider>
      <ConfirmProvider>
        <SnapshotPanel diagramId="d1" canEdit excalidrawApiRef={excalidrawApiRef} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

describe("SnapshotPanel", () => {
  beforeEach(() => vi.restoreAllMocks());

  test("a failed load shows an error with a retry instead of 'No snapshots yet'", async () => {
    const list = vi.spyOn(snapshotsApi, "list").mockRejectedValueOnce(new Error("boom"));
    renderPanel();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Could not load the versions.",
    );
    expect(screen.queryByText(/No snapshots yet/)).toBeNull();

    list.mockResolvedValue({ snapshots: [makeMeta()] });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Release")).toBeTruthy();
  });

  test("unnamed versions of one day can be told apart, under who saved them", async () => {
    const at = (time: string) => `2026-12-30T${time}Z`;
    const byAgent = [at("18:00:05"), at("18:00:40"), at("19:30:00")];
    const byPerson = at("20:00:00");
    vi.spyOn(snapshotsApi, "list").mockResolvedValue({
      snapshots: [
        makeMeta({ id: "p", name: null, createdAt: byPerson }),
        ...byAgent.map((createdAt, i) =>
          makeMeta({ id: `a${i}`, name: null, trigger: "agent", createdAt }),
        ),
      ],
    });
    renderPanel();

    const listUnder = async (heading: string) =>
      within((await screen.findByText(heading)).parentElement!);
    const saved = await listUnder("Saved Versions");
    const automatic = await listUnder("Automatic Versions");
    expect(saved.getByText("Manual")).toBeTruthy();
    expect(saved.getByText(new Date(byPerson).toLocaleString())).toBeTruthy();
    expect(automatic.getAllByText("Before an agent's change")).toHaveLength(3);
    for (const time of byAgent) {
      expect(automatic.getAllByText(new Date(time).toLocaleString())).toHaveLength(1);
    }
  });

  test("leaving the name of a version empty changes nothing", async () => {
    vi.spyOn(snapshotsApi, "list").mockResolvedValue({
      snapshots: [makeMeta({ name: null, trigger: "restore" })],
    });
    const rename = vi.spyOn(snapshotsApi, "rename");
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Version actions" }));
    await userEvent.click(screen.getByRole("button", { name: "Name this version" }));
    await userEvent.click(screen.getByText("Automatic Versions"));

    expect(screen.getByText("Before a restore")).toBeTruthy();
    expect(rename).not.toHaveBeenCalled();
  });

  test("a failed version creation says so", async () => {
    vi.spyOn(snapshotsApi, "list").mockResolvedValue({ snapshots: [] });
    vi.spyOn(snapshotsApi, "create").mockRejectedValue(new Error("nope"));
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Create Version" }));
    expect(await screen.findByText("Could not create the version.")).toBeTruthy();
  });

  test("deleting a version asks first and only then deletes it", async () => {
    vi.spyOn(snapshotsApi, "list").mockResolvedValue({ snapshots: [makeMeta()] });
    const remove = vi.spyOn(snapshotsApi, "delete").mockResolvedValue(undefined as never);
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Version actions" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText(/Delete “Release”\? This cannot be undone\./)).toBeTruthy();
    expect(remove).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(remove).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Version actions" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Delete" }).at(-1)!);
    await waitFor(() => expect(remove).toHaveBeenCalledWith("d1", "s1"));
  });

  test("a failed restore keeps the confirmation open and reports it", async () => {
    vi.spyOn(snapshotsApi, "list").mockResolvedValue({ snapshots: [makeMeta()] });
    vi.spyOn(snapshotsApi, "get").mockRejectedValue(new Error("nope"));
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Version actions" }));
    await userEvent.click(screen.getByRole("button", { name: "Restore" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /Restore/ }));

    expect(await screen.findByText("Could not restore that version.")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  test("a failed restore from the preview reports it and gives the button back", async () => {
    vi.spyOn(snapshotsApi, "list").mockResolvedValue({ snapshots: [makeMeta()] });
    vi.spyOn(snapshotsApi, "get").mockResolvedValue({
      snapshot: { ...makeMeta(), elements: [], appState: {} },
    });
    const restore = vi.spyOn(snapshotsApi, "restore").mockRejectedValue(new Error("nope"));
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Version actions" }));
    await userEvent.click(screen.getByRole("button", { name: "Preview" }));
    await userEvent.click(await screen.findByRole("button", { name: "Restore this version" }));

    expect(await screen.findByText("Could not restore that version.")).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Restore this version" }));
    expect(restore).toHaveBeenCalledTimes(2);
  });
});
