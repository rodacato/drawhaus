import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OfflineRecoveryDialog } from "../components/OfflineRecoveryDialog";
import { ToastProvider } from "../components/Toast";
import type { Recovery } from "../lib/hooks/collaboration/useRecovery";

const offer = {
  elements: [{ id: "a" }, { id: "b" }],
  files: {},
  savedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  reason: "left" as const,
  kept: true,
};
const recovery = {
  offer: offer as Recovery["offer"],
  recover: vi.fn(async () => true),
  saveAsVersion: vi.fn(async () => {}) as Recovery["saveAsVersion"],
  discard: vi.fn(),
};
const show = (more: Partial<Recovery> = {}) =>
  render(
    <ToastProvider>
      <OfflineRecoveryDialog recovery={{ ...recovery, ...more }} />
    </ToastProvider>,
  );
const press = (name: RegExp) => userEvent.click(screen.getByRole("button", { name }));

describe("OfflineRecoveryDialog", () => {
  beforeEach(() => vi.clearAllMocks());

  test("says what was never saved, and does not show without anything to recover", () => {
    show();
    expect(screen.getByRole("dialog").textContent).toContain("changed 2 elements");
    expect(screen.getByRole("dialog").textContent).toContain("5m ago");
    show({ offer: null });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  test("says when the changes are back on the board but not saved", async () => {
    show({ recover: async () => false });
    await press(/recover/i);
    expect(await screen.findByText(/not saved yet/)).toBeTruthy();
  });

  test("a version that could not be saved leaves everything as it was, and says so", async () => {
    show({ saveAsVersion: vi.fn().mockRejectedValue(new Error("503")) });
    await press(/version/i);
    expect((await screen.findByRole("alert")).textContent).toContain("still in this browser");
    expect(recovery.discard).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /recover/i })).toHaveProperty("disabled", false),
    );
  });

  test("a guest, who has no versions, can recover or discard", async () => {
    show({ saveAsVersion: null });
    expect(screen.queryByRole("button", { name: /version/i })).toBeNull();
    await press(/discard/i);
    expect(recovery.discard).toHaveBeenCalledTimes(1);
  });
});
