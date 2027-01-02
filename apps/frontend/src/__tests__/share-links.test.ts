import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/api/share", () => ({
  shareApi: { list: vi.fn(), create: vi.fn() },
}));

import { shareApi } from "@/api/share";
import { createShareLink, findOrCreateEmbedCode } from "../lib/share-links";

const future = new Date(Date.now() + 3_600_000).toISOString();

beforeEach(() => {
  vi.mocked(shareApi.list).mockReset();
  vi.mocked(shareApi.create).mockReset();
});

describe("findOrCreateEmbedCode", () => {
  test("reuses a viewer link that does not expire", async () => {
    vi.mocked(shareApi.list).mockResolvedValue({
      links: [{ token: "lasts", role: "viewer", expiresAt: null, isMine: true }],
    });
    expect(await findOrCreateEmbedCode("d1")).toContain(
      `src="${globalThis.location.origin}/embed/lasts"`,
    );
    expect(shareApi.create).not.toHaveBeenCalled();
  });

  test("does not reuse a link that will expire, one of another role or one of another person", async () => {
    vi.mocked(shareApi.list).mockResolvedValue({
      links: [
        { token: "ends", role: "viewer", expiresAt: future, isMine: true },
        { token: "of-another", role: "viewer", expiresAt: null, isMine: false },
        { token: "other-role", role: "editor", expiresAt: null, isMine: true },
      ],
    });
    vi.mocked(shareApi.create).mockResolvedValue({ shareLink: { token: "fresh" } });
    expect(await findOrCreateEmbedCode("d1")).toContain("/embed/fresh");
    expect(shareApi.create).toHaveBeenCalledWith("d1", "viewer", undefined);
  });
});

test("createShareLink fails loudly when the server returns no token", async () => {
  vi.mocked(shareApi.create).mockResolvedValue({});
  await expect(createShareLink("d1", "viewer")).rejects.toThrow(/no share token/);
});
