import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { shareApi } from "@/api/share";
import { SharePanel } from "@/components/board-sidebar/SharePanel";
import { findOrCreateEmbedCode } from "@/lib/share-links";
import { findShareAccess } from "@/lib/hooks/useCollaboration";
import type { ShareAccess } from "@/lib/hooks/collaboration/types";
import { renderWithProviders } from "./_helpers/render";

const temporary = {
  token: "one-day",
  role: "viewer",
  expiresAt: "2999-01-01T00:00:00Z",
  isMine: true,
};
const permanent = { token: "lasts", role: "viewer", expiresAt: null, isMine: true };
const writeText = vi.fn();

function renderPanel(shareAccess: ShareAccess = "allowed") {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  renderWithProviders(
    <SharePanel
      diagramId="d1"
      shareAccess={shareAccess}
      presenceUsers={[]}
      followingUserId={null}
      onFollow={() => {}}
      onCreateEmbedCode={() => findOrCreateEmbedCode("d1")}
    />,
  );
}

async function copyEmbed() {
  const user = userEvent.setup();
  renderPanel();
  await user.click(screen.getByRole("button", { name: "Copy embed code" }));
}

beforeEach(() => {
  vi.restoreAllMocks();
  writeText.mockReset().mockResolvedValue(undefined);
});

describe("SharePanel embed", () => {
  test("does not use a link that will expire, and leaves it as it is", async () => {
    vi.spyOn(shareApi, "list").mockResolvedValue({ links: [temporary] } as never);
    const create = vi
      .spyOn(shareApi, "create")
      .mockResolvedValue({ shareLink: { token: "lasts" } } as never);
    const remove = vi.spyOn(shareApi, "deleteLink");

    await copyEmbed();

    expect(await screen.findByText("Copied!")).toBeTruthy();
    expect(writeText.mock.calls[0][0]).toContain("/embed/lasts");
    expect(create.mock.calls).toEqual([["d1", "viewer", undefined]]);
    expect(remove).not.toHaveBeenCalled();
  });

  test("reuses a permanent link", async () => {
    vi.spyOn(shareApi, "list").mockResolvedValue({ links: [temporary, permanent] } as never);
    const create = vi.spyOn(shareApi, "create");

    await copyEmbed();

    expect(await screen.findByText("Copied!")).toBeTruthy();
    expect(writeText.mock.calls[0][0]).toContain("/embed/lasts");
    expect(create).not.toHaveBeenCalled();
  });

  test("shows the code to copy by hand when the browser refuses", async () => {
    vi.spyOn(shareApi, "list").mockResolvedValue({ links: [permanent] } as never);
    writeText.mockRejectedValue(new Error("NotAllowedError"));

    await copyEmbed();

    expect(await screen.findByText(/Could not copy the embed code/)).toBeTruthy();
    expect(screen.getByText(/\/embed\/lasts/)).toBeTruthy();
    expect(screen.queryByText("Copied!")).toBeNull();
  });

  test("says why when the server refuses a new link", async () => {
    const reason = "Maximum of 20 share links per diagram reached. Delete unused links first.";
    vi.spyOn(shareApi, "list").mockResolvedValue({ links: [temporary] } as never);
    vi.spyOn(shareApi, "create").mockRejectedValue({
      response: { status: 409, data: { error: reason } },
    });

    await copyEmbed();

    expect(await screen.findByText(`Could not create the embed link. ${reason}`)).toBeTruthy();
    expect(writeText).not.toHaveBeenCalled();
  });
});

describe("SharePanel links", () => {
  test("opens the same dialog as the dashboard, and making it visible creates nothing", async () => {
    vi.spyOn(shareApi, "list").mockResolvedValue({ links: [temporary] } as never);
    const create = vi.spyOn(shareApi, "create");
    renderPanel();

    await userEvent.click(screen.getByRole("button", { name: "Share or manage links" }));

    const dialog = await screen.findByRole("dialog", { name: "Share Diagram" });
    expect(await within(dialog).findByRole("button", { name: "Delete link" })).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  test("deleting the link of the embed code takes the code away", async () => {
    const list = vi.spyOn(shareApi, "list").mockResolvedValue({ links: [permanent] } as never);
    vi.spyOn(shareApi, "deleteLink").mockResolvedValue({} as never);
    await copyEmbed();
    expect(await screen.findByText(/\/embed\/lasts/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Share or manage links" }));
    const remove = await screen.findByRole("button", { name: "Delete link" });
    list.mockResolvedValue({ links: [] } as never);
    await userEvent.click(remove);

    await vi.waitFor(() => expect(screen.queryByText(/\/embed\/lasts/)).toBeNull());
  });

  test("who can only view is told why there is nothing to share", () => {
    renderPanel("read-only");

    expect(screen.getByText("Only people who can edit this board can share it.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("a page of somebody who is not signed in any more shares nothing", () => {
    renderPanel("stopped");

    expect(screen.queryByRole("button")).toBeNull();
  });

  test.each([
    { isSamePerson: true, userRole: null, access: "allowed" },
    { isSamePerson: true, userRole: "owner", access: "allowed" },
    { isSamePerson: true, userRole: "viewer", access: "read-only" },
    { isSamePerson: false, userRole: "owner", access: "stopped" },
  ])("role $userRole, same person $isSamePerson: $access", ({ access, ...state }) => {
    expect(findShareAccess(state)).toBe(access);
  });
});
