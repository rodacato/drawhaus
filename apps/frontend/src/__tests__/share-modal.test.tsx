import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/api/share", () => ({
  shareApi: { list: vi.fn(), create: vi.fn(), deleteLink: vi.fn() },
}));

const toast = vi.fn();
vi.mock("@/components/Toast", () => ({ useToast: () => toast }));

import { shareApi } from "@/api/share";
import { ShareModal } from "@/components/ShareModal";

const createdAt = "2026-12-01T00:00:00Z";
const permanentViewer = { token: "view", role: "viewer", expiresAt: null, createdAt, isMine: true };
const temporaryEditor = {
  token: "edit",
  role: "editor",
  expiresAt: "2999-01-01T00:00:00Z",
  createdAt,
  isMine: true,
};
const urlOf = (token: string) => `${window.location.origin}/share/${token}`;
const writeText = vi.fn();
const button = (name: string) => screen.findByRole("button", { name });
const copyExisting = () =>
  screen.findByRole("button", { name: "Copy link", description: /^You already have this link/ });
const GONE = "That link was deleted, or you can no longer manage it.";
const messages = () => toast.mock.calls.map(([message]) => message);

async function open(links: object[] = []) {
  vi.mocked(shareApi.list).mockResolvedValue({ links });
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<ShareModal open onClose={() => {}} diagramId="d1" />);
  await vi.waitFor(() => expect(screen.queryByText("Loading...")).toBeNull());
  return user;
}

beforeEach(() => {
  toast.mockReset();
  writeText.mockReset().mockResolvedValue(undefined);
  vi.mocked(shareApi.list).mockReset();
  vi.mocked(shareApi.deleteLink)
    .mockReset()
    .mockResolvedValue(undefined as never);
  vi.mocked(shareApi.create)
    .mockReset()
    .mockResolvedValue({ shareLink: { token: "tok-1" } });
});

describe("ShareModal", () => {
  test("choosing who can edit and when it ends creates nothing, and says what would happen", async () => {
    const user = await open();
    expect(screen.getByText("Anyone with the link can view. It does not expire.")).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("Role"), "editor");
    await user.type(screen.getByLabelText("Expires in (days)"), "7");

    expect(screen.getByText(/^Anyone with the link can edit\. It expires on /)).toBeTruthy();
    expect(shareApi.create).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  test("creates a link with that role and end, and copies it", async () => {
    const user = await open();
    await user.selectOptions(screen.getByLabelText("Role"), "editor");
    await user.type(screen.getByLabelText("Expires in (days)"), "7");
    await user.click(await button("Create and copy link"));

    await button("Copied!");
    expect(vi.mocked(shareApi.create).mock.calls).toEqual([["d1", "editor", 168]]);
    expect(writeText.mock.calls).toEqual([[urlOf("tok-1")]]);
  });

  test("copies the link that exists instead of creating another", async () => {
    const user = await open([permanentViewer]);
    expect(screen.getByText(/^You already have this link\./)).toBeTruthy();
    await user.click(await copyExisting());

    await button("Copied!");
    expect(writeText.mock.calls).toEqual([[urlOf("view")]]);
    expect(shareApi.create).not.toHaveBeenCalled();
  });

  test("a link of another person is not taken as one of yours", async () => {
    await open([{ ...permanentViewer, isMine: false }]);

    expect(await button("Create and copy link")).toBeTruthy();
    expect(screen.getByText(/by someone else$/)).toBeTruthy();
  });

  test("a link that was deleted elsewhere is not copied, and nothing is created instead", async () => {
    const user = await open([permanentViewer]);
    vi.mocked(shareApi.list).mockResolvedValue({ links: [] });
    await user.click(await copyExisting());

    expect(await button("Create and copy link")).toBeTruthy();
    expect(messages()).toEqual([GONE]);
    expect(writeText).not.toHaveBeenCalled();
    expect(shareApi.create).not.toHaveBeenCalled();
  });

  test("deleting a link that the server does not find takes it off the list, and does not say it worked", async () => {
    const user = await open([permanentViewer]);
    vi.mocked(shareApi.deleteLink).mockRejectedValue({ response: { status: 404 } });
    vi.mocked(shareApi.list).mockResolvedValue({ links: [] });
    await user.click(await button("Delete link"));

    expect(await screen.findByText("None yet")).toBeTruthy();
    expect(messages()).toEqual([GONE]);
  });

  test("a second click after creating a link copies the same one", async () => {
    const user = await open();
    vi.mocked(shareApi.list).mockResolvedValue({ links: [{ ...permanentViewer, token: "tok-1" }] });
    await user.click(await button("Create and copy link"));
    await user.click(await button("Copied!"));

    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(shareApi.create).toHaveBeenCalledTimes(1);
  });

  test("a second click after creating a link that expires does not create another", async () => {
    const user = await open();
    await user.type(screen.getByLabelText("Expires in (days)"), "7");
    await user.click(await button("Create and copy link"));
    await user.click(await button("Copied!"));

    expect(shareApi.create).toHaveBeenCalledTimes(1);
  });

  test("a link of the list to copy by hand says what it is, and goes when it is deleted", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const user = await open([temporaryEditor]);
    await user.click(await button("Copy link"));
    const box = await screen.findByLabelText<HTMLInputElement>("Editor link");
    expect(box.value).toBe(urlOf("edit"));

    vi.mocked(shareApi.list).mockResolvedValue({ links: [] });
    await user.click(await button("Copy link"));
    await vi.waitFor(() => expect(screen.queryByLabelText("Editor link")).toBeNull());
  });

  test("while a link is checked, no other can be copied or deleted", async () => {
    const user = await open([temporaryEditor]);
    let answer: (value: object) => void = () => {};
    vi.mocked(shareApi.list).mockReturnValue(new Promise((done) => (answer = done)) as never);
    await user.click(await button("Copy link"));

    for (const name of ["Create and copy link", "Copy link", "Delete link"]) {
      expect((await button(name)).getAttribute("aria-disabled")).toBe("true");
    }
    answer({ links: [temporaryEditor] });
    await vi.waitFor(() => expect(writeText.mock.calls).toEqual([[urlOf("edit")]]));
    expect((await button("Delete link")).getAttribute("aria-disabled")).toBe("false");
  });

  test.each(["row", "main button"])(
    "a link whose role changed is not copied, from the %s",
    async (from) => {
      const editor = { ...permanentViewer, role: "editor" };
      const user = await open([editor]);
      await user.selectOptions(screen.getByLabelText("Role"), "editor");
      vi.mocked(shareApi.list).mockResolvedValue({ links: [permanentViewer] });
      const main = await copyExisting();
      const row = screen.getAllByRole("button", { name: "Copy link" }).find((b) => b !== main)!;
      await user.click(from === "row" ? row : main);

      expect(await screen.findByText("Viewer Link")).toBeTruthy();
      expect(messages()).toEqual([
        "What that link lets people do changed. Check it and try again.",
      ]);
      expect(writeText).not.toHaveBeenCalled();
    },
  );

  test("the keyboard keeps its place after a copy, and stays in the window after a delete", async () => {
    const user = await open([temporaryEditor]);
    const copy = await button("Copy link");
    copy.focus();
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(document.activeElement).toBe(copy);

    vi.mocked(shareApi.list).mockResolvedValue({ links: [] });
    (await button("Delete link")).focus();
    await user.keyboard("{Enter}");
    await screen.findByText("None yet");
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "Links you can manage" }),
    );
  });

  test("a second click on delete does nothing", async () => {
    const user = await open([temporaryEditor]);
    let done: (value: object) => void = () => {};
    vi.mocked(shareApi.deleteLink).mockReturnValue(new Promise((ok) => (done = ok)) as never);
    await user.dblClick(await button("Delete link"));
    done({});

    await vi.waitFor(() => expect(shareApi.list).toHaveBeenCalledTimes(2));
    expect(shareApi.deleteLink).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });

  test("a second click on try again does not ask twice", async () => {
    vi.mocked(shareApi.list).mockRejectedValueOnce(new Error("offline"));
    render(<ShareModal open onClose={() => {}} diagramId="d1" />);
    const retry = await button("Try again");
    let answer: (value: object) => void = () => {};
    vi.mocked(shareApi.list).mockReturnValue(new Promise((ok) => (answer = ok)) as never);
    await userEvent.dblClick(retry);
    await act(async () => answer({ links: [] }));

    expect(await screen.findByText("None yet")).toBeTruthy();
    expect(shareApi.list).toHaveBeenCalledTimes(2);
  });

  test("while it works it says so, and can be closed", async () => {
    vi.mocked(shareApi.list).mockResolvedValue({ links: [temporaryEditor] });
    const close = vi.fn();
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ShareModal open onClose={close} diagramId="d1" />);
    writeText.mockReturnValue(new Promise(() => {}));
    await user.click(await button("Copy link"));

    expect(screen.getByRole("status").textContent).toBe("Copying...");
    await user.click(await button("Close"));
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("a delete whose answer was lost counts as done when the link is gone", async () => {
    const onLinkDeleted = vi.fn();
    vi.mocked(shareApi.list).mockResolvedValueOnce({ links: [temporaryEditor] });
    vi.mocked(shareApi.list).mockResolvedValue({ links: [] });
    vi.mocked(shareApi.deleteLink).mockRejectedValue(new Error("offline"));
    render(<ShareModal open onClose={() => {}} diagramId="d1" onLinkDeleted={onLinkDeleted} />);
    await userEvent.click(await button("Delete link"));

    expect(await screen.findByText("None yet")).toBeTruthy();
    await vi.waitFor(() => expect(onLinkDeleted.mock.calls).toEqual([["edit"]]));
    expect(toast).not.toHaveBeenCalled();
  });

  test("a delete that failed says so and keeps the link", async () => {
    const user = await open([temporaryEditor]);
    vi.mocked(shareApi.deleteLink).mockRejectedValue(new Error("offline"));
    await user.click(await button("Delete link"));

    await vi.waitFor(() => expect(messages()).toEqual(["Could not delete the link"]));
    expect(screen.getByText("Editor Link")).toBeTruthy();
  });

  test("after a failed creation it waits for the list before it lets go", async () => {
    const user = await open();
    vi.mocked(shareApi.create).mockRejectedValue(new Error("offline"));
    let answer: (value: object) => void = () => {};
    vi.mocked(shareApi.list).mockReturnValue(new Promise((ok) => (answer = ok)) as never);
    await user.click(await button("Create and copy link"));
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    await user.click(await button("Creating..."));
    expect(shareApi.create).toHaveBeenCalledTimes(1);

    await act(async () => answer({ links: [permanentViewer] }));
    expect(await copyExisting()).toBeTruthy();
  });

  test("who has no permission is told so", async () => {
    vi.mocked(shareApi.list).mockRejectedValue({ response: { status: 403 } });
    render(<ShareModal open onClose={() => {}} diagramId="d1" />);

    expect((await screen.findByRole("alert")).textContent).toContain("You do not have permission");
  });

  test("does not offer a link that will expire as the one that does not", async () => {
    const user = await open([temporaryEditor]);
    await user.selectOptions(screen.getByLabelText("Role"), "editor");

    expect(await button("Create and copy link")).toBeTruthy();
  });

  test("a clipboard failure is not a creation failure, and leaves the link to copy by hand", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const user = await open();
    await user.click(await button("Create and copy link"));

    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(messages()).toEqual(["Link created, but it could not be copied. Copy it from the box."]);
    expect(screen.getByLabelText<HTMLInputElement>("Viewer link").value).toBe(urlOf("tok-1"));
    expect(shareApi.list).toHaveBeenCalledTimes(2);
  });

  test("a failed creation says why, and shows no link", async () => {
    const error = "Maximum of 20 share links per diagram reached. Delete unused links first.";
    vi.mocked(shareApi.create).mockRejectedValue({ response: { status: 409, data: { error } } });
    const user = await open();
    await user.click(await button("Create and copy link"));

    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(messages()).toEqual([`Could not create the share link. ${error}`]);
    expect(screen.queryByLabelText("Viewer link")).toBeNull();
  });

  test("deleting the link that is shown takes it away", async () => {
    const user = await open([permanentViewer]);
    await user.click(await copyExisting());
    await screen.findByLabelText("Viewer link");
    vi.mocked(shareApi.list).mockResolvedValue({ links: [] });
    await user.click(await button("Delete link"));

    await vi.waitFor(() => expect(screen.queryByLabelText("Viewer link")).toBeNull());
    expect(await button("Create and copy link")).toBeTruthy();
  });

  test("a failed load can be tried again, and does not say that there are no links", async () => {
    vi.mocked(shareApi.list).mockRejectedValueOnce(new Error("offline"));
    render(<ShareModal open onClose={() => {}} diagramId="d1" />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load the links.");
    expect(screen.queryByText("None yet")).toBeNull();
    expect((await button("Create and copy link")).getAttribute("aria-disabled")).toBe("true");

    vi.mocked(shareApi.list).mockResolvedValue({ links: [permanentViewer] });
    await userEvent.click(await button("Try again"));
    expect(await screen.findByText("Never expires")).toBeTruthy();
  });
});
