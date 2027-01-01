import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { shareApi } from "@/api/share";
import { SharePanel } from "@/components/board-sidebar/SharePanel";
import { findOrCreateEmbedCode, findOrCreateShareUrl } from "@/lib/share-links";
import { renderWithProviders } from "./_helpers/render";

const temporary = { token: "one-day", role: "viewer", expiresAt: "2999-01-01T00:00:00Z" };
const permanent = { token: "lasts", role: "viewer", expiresAt: null };
const writeText = vi.fn();

async function copyEmbed() {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  renderWithProviders(
    <SharePanel
      presenceUsers={[]}
      followingUserId={null}
      onFollow={() => {}}
      onCreateShareLink={(role) => findOrCreateShareUrl("d1", role)}
      onCreateEmbedCode={() => findOrCreateEmbedCode("d1")}
    />,
  );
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
    expect(create.mock.calls).toEqual([["d1", "viewer"]]);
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
