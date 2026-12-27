import type { Page } from "@playwright/test";
import { test, expect, loginApi, SIGNED_OUT } from "../../fixtures/test";
import { createDiagram, createShareLink, liveElementIds } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { sharedBoard } from "../../support/team";

/** A socket that can be cut, and stays cut: neither WebSocket nor polling gets through. */
async function cuttableSocket(page: Page) {
  const state = { down: false, close: () => {} };
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    if (state.down) {
      ws.close();
      return;
    }
    ws.connectToServer();
    state.close = () => ws.close();
  });
  await page.route(/\/socket\.io\//, (route) => (state.down ? route.abort() : route.continue()));
  return {
    cut: () => {
      state.down = true;
      state.close();
    },
    restore: () => {
      state.down = false;
    },
  };
}

test.describe("Boards without a connection", () => {
  test.describe.configure({ timeout: 90_000 });

  test("what two people draw while one has no network is all there after it", async ({
    createUser,
    openAs,
  }) => {
    const { owner, diagram, ownerBoard, teammateBoard } = await sharedBoard(
      { createUser, openAs },
      { title: "No Network" },
    );
    const socket = await cuttableSocket(ownerBoard.page);
    await ownerBoard.open(diagram.id);
    await teammateBoard.open(diagram.id);
    await ownerBoard.waitForEditorRole();
    await teammateBoard.waitForEditorRole();
    await ownerBoard.drawRectangle(400, 200);
    await ownerBoard.waitUntilSaved();
    await expect.poll(() => teammateBoard.elementIds()).toHaveLength(1);

    socket.cut();
    await ownerBoard.page.context().setOffline(true);
    await ownerBoard.drawRectangle(750, 200);
    await teammateBoard.drawRectangle(400, 420);
    await teammateBoard.waitUntilSaved();
    await expect(ownerBoard.saveBadge).toHaveText("Error");
    // Longer than the 13 s after which the board used to give up.
    await ownerBoard.page.waitForTimeout(16_000);
    expect(await ownerBoard.elementIds()).toHaveLength(2);
    expect(await liveElementIds(owner.api, diagram.id)).toHaveLength(2);

    socket.restore();
    await ownerBoard.page.context().setOffline(false);

    await expect.poll(() => ownerBoard.elementIds()).toHaveLength(3);
    await expect.poll(() => teammateBoard.elementIds()).toHaveLength(3);
    await ownerBoard.waitUntilSaved();
    const drawn = (await ownerBoard.elementIds()).sort();
    await ownerBoard.page.reload();
    await ownerBoard.waitForCanvas();
    await expect.poll(async () => (await ownerBoard.elementIds()).sort()).toEqual(drawn);
    expect((await liveElementIds(owner.api, diagram.id)).sort()).toEqual(drawn);
  });

  test("with only the socket down, a save is merged and the teammate keeps an open drag", async ({
    createUser,
    openAs,
  }) => {
    const { owner, diagram, ownerBoard, teammateBoard } = await sharedBoard(
      { createUser, openAs },
      { title: "No Socket" },
    );
    const socket = await cuttableSocket(ownerBoard.page);
    await ownerBoard.open(diagram.id);
    await teammateBoard.open(diagram.id);
    await ownerBoard.waitForEditorRole();
    await teammateBoard.waitForEditorRole();

    socket.cut();
    await teammateBoard.drawRectangle(400, 420);
    await teammateBoard.waitUntilSaved();
    await teammateBoard.selectTool("rectangle");
    const start = await teammateBoard.canvasPoint(750, 420);
    await teammateBoard.page.mouse.move(start.x, start.y);
    await teammateBoard.page.mouse.down();
    await teammateBoard.page.mouse.move(start.x + 60, start.y + 60, { steps: 4 });

    await ownerBoard.drawRectangle(400, 200);
    await ownerBoard.waitUntilSaved();
    await expect.poll(() => teammateBoard.elementIds()).toHaveLength(3);

    await teammateBoard.page.mouse.move(start.x + 120, start.y + 90, { steps: 4 });
    await teammateBoard.page.mouse.up();
    await expect.poll(() => liveElementIds(owner.api, diagram.id)).toHaveLength(3);
    const dragged = (await teammateBoard.elements()).find(({ width }) => Math.round(width) === 120);
    expect(dragged).toBeDefined();
  });

  test("Back right after drawing keeps the drawing", async ({ createUser, openAs }) => {
    const owner = await createUser("owner");
    const diagram = await createDiagram(owner.api, { title: "Leaving" });
    const board = new BoardPage(await openAs(owner.storageState));
    await board.page.goto("/dashboard");
    await board.page.locator(`a[href="/board/${diagram.id}"]`).click();
    await board.waitForCanvas();
    await board.waitForEditorRole();

    await board.drawRectangle();
    const drawn = await board.elementIds();
    expect(drawn).toHaveLength(1);
    await board.page.goBack();

    await expect(board.page).toHaveURL(/\/dashboard/);
    await expect.poll(() => liveElementIds(owner.api, diagram.id)).toEqual(drawn);
  });

  test("a guest who draws without a connection is saved when it is back", async ({
    createUser,
    openAs,
  }) => {
    const owner = await createUser("owner");
    const diagram = await createDiagram(owner.api, { title: "Guest Offline" });
    const token = await createShareLink(owner.api, diagram.id, "editor");
    const guest = new BoardPage(await openAs(SIGNED_OUT));
    const socket = await cuttableSocket(guest.page);
    await guest.page.goto(`/share/${token}`);
    await guest.page.locator('input[type="text"]').fill("Visitor");
    await guest.page.locator('input[type="text"]').press("Enter");
    await guest.waitForCanvas();
    await guest.waitForEditorRole();

    socket.cut();
    await guest.page.context().setOffline(true);
    await guest.drawRectangle();
    const drawn = await guest.elementIds();
    await guest.page.waitForTimeout(2_500);
    await expect(guest.saveBadge).toHaveText("Unsaved");
    expect(await liveElementIds(owner.api, diagram.id)).toEqual([]);

    socket.restore();
    await guest.page.context().setOffline(false);

    await expect.poll(() => liveElementIds(owner.api, diagram.id)).toEqual(drawn);
    await guest.waitUntilSaved();
  });

  /** Prepares a board to draw with no network, and to reload its page when it is back. */
  async function unsavedWorkOn(board: BoardPage) {
    const socket = await cuttableSocket(board.page);
    const { page } = board;
    return async () => {
      socket.cut();
      await page.context().setOffline(true);
      await board.drawRectangle(750, 200);
      await expect(board.saveBadge).toHaveText("Error");
      // The page that closes must not get its work through, or there would be nothing to recover.
      const save = /\/api\/diagrams\/[^/]+\/scene$/;
      await page.route(save, (route) => route.abort());
      await page.context().setOffline(false);
      await page.route(/\/board\/[^/]+$/, (route) => {
        socket.restore();
        return route.continue();
      });
      await page.reload();
      await page.unroute(save);
      await board.waitForCanvas();
    };
  }

  test("work without a network is offered after a reload, and keeps what others did", async ({
    createUser,
    openAs,
  }) => {
    const { owner, diagram, ownerBoard, teammateBoard } = await sharedBoard(
      { createUser, openAs },
      { title: "Recover" },
    );
    const drawAndReload = await unsavedWorkOn(ownerBoard);
    await ownerBoard.open(diagram.id);
    await ownerBoard.waitForEditorRole();
    await teammateBoard.open(diagram.id);
    await teammateBoard.waitForEditorRole();
    await teammateBoard.drawRectangle(400, 420);
    await teammateBoard.waitUntilSaved();

    await drawAndReload();
    const dialog = ownerBoard.page.getByRole("dialog", { name: "Unsaved changes" });
    await expect(dialog).toContainText("one element");
    expect(await liveElementIds(owner.api, diagram.id)).toHaveLength(1);
    await dialog.getByRole("button", { name: "Recover my changes" }).click();

    await expect(dialog).toHaveCount(0);
    await expect.poll(() => liveElementIds(owner.api, diagram.id)).toHaveLength(2);
    await expect.poll(() => teammateBoard.elementIds()).toHaveLength(2);
    await ownerBoard.waitUntilSaved();
    await ownerBoard.page.reload();
    await ownerBoard.waitForCanvas();
    await expect.poll(() => ownerBoard.elementIds()).toHaveLength(2);
    await ownerBoard.page.waitForTimeout(1_000);
    await expect(dialog).toHaveCount(0);
  });

  test("unsaved work can be stored as a version, without touching the board", async ({
    createUser,
    openAs,
  }) => {
    const owner = await createUser("owner");
    const diagram = await createDiagram(owner.api, { title: "Version" });
    const board = new BoardPage(await openAs(owner.storageState));
    const drawAndReload = await unsavedWorkOn(board);
    await board.open(diagram.id);
    await board.waitForEditorRole();

    await drawAndReload();
    await board.page.getByRole("button", { name: "Save as a version" }).click();

    await expect(board.page.getByRole("dialog", { name: "Unsaved changes" })).toHaveCount(0);
    expect(await board.elementIds()).toEqual([]);
    const versions = `/api/diagrams/${diagram.id}/snapshots`;
    const { snapshots } = await (await owner.api.get(versions)).json();
    const saved = snapshots.find(({ name }: { name: string | null }) => name);
    const { snapshot } = await (await owner.api.get(`${versions}/${saved.id}`)).json();
    expect(snapshot.elements).toHaveLength(1);
  });

  test("signing out right after drawing saves it, and leaves nothing of it in the browser", async ({
    createUser,
    openAs,
  }) => {
    const owner = await createUser("owner");
    const diagram = await createDiagram(owner.api, { title: "Last One" });
    const board = new BoardPage(await openAs(owner.storageState));
    await board.open(diagram.id);
    await board.waitForEditorRole();
    await board.drawRectangle();
    const drawn = await board.elementIds();

    await board.page.getByTitle("Settings", { exact: true }).click();
    await board.page.getByRole("button", { name: "Logout" }).click();

    await expect(board.page).toHaveURL(/\/login/);
    const left = await board.page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(left).not.toContain(drawn[0]);
    const again = await loginApi(owner.email, owner.password);
    expect(await liveElementIds(again, diagram.id)).toEqual(drawn);
    await again.dispose();
  });

  test("a network that blocks WebSocket still gets a live board, also for a guest", async ({
    createUser,
    openAs,
  }) => {
    const owner = await createUser("owner");
    const diagram = await createDiagram(owner.api, { title: "No WebSocket" });
    const token = await createShareLink(owner.api, diagram.id, "editor");
    const board = new BoardPage(await openAs(owner.storageState));
    const guest = new BoardPage(await openAs(SIGNED_OUT));
    for (const { page } of [board, guest]) {
      // Nothing listens there, so the browser reports the error of a network that blocks it.
      await page.addInitScript(() => {
        globalThis.WebSocket = new Proxy(WebSocket, {
          construct: (Real, [url, ...rest]) =>
            new Real(String(url).includes("/socket.io/") ? "ws://127.0.0.1:1/" : url, ...rest),
        });
      });
    }
    await board.open(diagram.id);
    await board.waitForEditorRole();
    await guest.page.goto(`/share/${token}`);
    await guest.page.locator('input[type="text"]').fill("Visitor");
    await guest.page.locator('input[type="text"]').press("Enter");
    await guest.waitForCanvas();
    await guest.waitForEditorRole();

    await guest.drawRectangle(400, 420);
    await guest.waitUntilSaved();
    await expect.poll(() => board.elementIds()).toHaveLength(1);
    await board.drawRectangle(750, 200);
    await expect.poll(() => guest.elementIds()).toHaveLength(2);
    await expect.poll(() => liveElementIds(owner.api, diagram.id)).toHaveLength(2);
  });

  test("a session that ended goes to the login without a question, and the work is offered after it", async ({
    createUser,
    openAs,
  }) => {
    const owner = await createUser("owner");
    const diagram = await createDiagram(owner.api, { title: "Session Over" });
    const board = new BoardPage(await openAs(owner.storageState));
    const { page } = board;
    const socket = await cuttableSocket(page);
    await board.open(diagram.id);
    await board.waitForEditorRole();
    let questions = 0;
    page.on("dialog", async (dialog) => {
      questions += 1;
      await dialog.dismiss();
    });

    socket.cut();
    expect((await owner.api.post("/api/auth/logout")).ok()).toBeTruthy();
    await board.drawRectangle();
    const drawn = await board.elementIds();

    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
    expect(questions).toBe(0);
    socket.restore();
    const again = await loginApi(owner.email, owner.password);
    await page.context().addCookies((await again.storageState()).cookies);
    await board.open(diagram.id);
    await page.getByRole("button", { name: "Recover my changes" }).click();
    await expect.poll(() => liveElementIds(again, diagram.id)).toEqual(drawn);
    await again.dispose();
  });

  test("a board does not save as somebody else who signed in on the same browser", async ({
    createUser,
    openAs,
  }) => {
    const { owner, teammate, diagram, ownerBoard } = await sharedBoard(
      { createUser, openAs },
      { title: "Same Browser" },
    );
    const { page } = ownerBoard;
    const socket = await cuttableSocket(page);
    await ownerBoard.open(diagram.id);
    await ownerBoard.waitForEditorRole();

    socket.cut();
    await page.context().setOffline(true);
    await ownerBoard.drawRectangle();
    await expect(ownerBoard.saveBadge).toHaveText("Error");
    await page.context().addCookies(teammate.storageState.cookies);
    socket.restore();
    await page.context().setOffline(false);

    await expect(page.getByText(/Somebody else signed in on this browser/)).toBeVisible();
    await page.waitForTimeout(4_000);
    expect(await liveElementIds(owner.api, diagram.id)).toEqual([]);
    const copies = await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith("drawhaus_unsaved_")),
    );
    expect(copies).toEqual([`drawhaus_unsaved_${owner.id}_${diagram.id}`]);
  });

  test("a comment is not written as somebody else who signed in on the same browser", async ({
    createUser,
    openAs,
  }) => {
    const { owner, teammate, diagram, ownerBoard } = await sharedBoard(
      { createUser, openAs },
      { title: "Whose Comment" },
    );
    const { page } = ownerBoard;
    const socket = await cuttableSocket(page);
    await ownerBoard.open(diagram.id);
    await ownerBoard.waitForEditorRole();
    await page.getByTitle("Comments", { exact: true }).click();

    socket.cut();
    await page.context().addCookies(teammate.storageState.cookies);
    await page.getByLabel("New comment").fill("From the owner");
    await page.getByRole("button", { name: "Post" }).click();

    await expect(page.getByText(/Somebody else signed in on this browser/)).toBeVisible();
    await expect(page.getByLabel("New comment")).toBeDisabled();
    const comments = await owner.api.get(`/api/diagrams/${diagram.id}/comments`);
    expect((await comments.json()).threads).toEqual([]);
  });

  test("a board left open after a sign-out in another tab is only to read", async ({
    createUser,
    openAs,
  }) => {
    const owner = await createUser("owner");
    const diagram = await createDiagram(owner.api, { title: "Two Tabs" });
    const board = new BoardPage(await openAs(owner.storageState));
    await board.open(diagram.id);
    await board.waitForEditorRole();
    await board.drawRectangle();
    await board.waitUntilSaved();

    const otherTab = await board.page.context().newPage();
    await otherTab.goto("/dashboard");
    await otherTab.getByTitle("Log out").click();
    await expect(otherTab).toHaveURL(/\/login/);

    await expect(board.page.getByText(/You logged out in another tab/)).toBeVisible();
    await expect(board.viewMode).toBeVisible();
    expect(await board.elementIds()).toHaveLength(1);
  });

  test("a board that is too large says so, keeps its socket and saves again after an undo", async ({
    createUser,
    openAs,
  }) => {
    const {
      owner,
      diagram,
      ownerBoard: board,
      teammateBoard,
    } = await sharedBoard({ createUser, openAs }, { title: "Too Large" });
    const { page } = board;
    await teammateBoard.open(diagram.id);
    await teammateBoard.waitForEditorRole();
    let sockets = 0;
    page.on("websocket", (ws) => (sockets += ws.url().includes("/socket.io/") ? 1 : 0));
    await board.open(diagram.id);
    await board.waitForEditorRole();
    await board.drawRectangle();
    await board.waitUntilSaved();
    const before = sockets;

    const center = await board.canvasPoint(600, 400);
    await page.mouse.move(center.x, center.y);
    await page.evaluate(() => {
      const elements = Array.from({ length: 60 }, (_, i) => ({
        id: `big-${i}`,
        type: "rectangle",
        x: i * 10,
        y: 0,
        width: 40,
        height: 40,
        customData: { note: "x".repeat(100_000) },
      }));
      const clipboardData = new DataTransfer();
      clipboardData.setData(
        "text/plain",
        JSON.stringify({ type: "excalidraw/clipboard", elements, files: {} }),
      );
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
    });
    await expect.poll(() => board.elementIds()).toHaveLength(61);

    await expect(board.page.getByText("Too large", { exact: true })).toBeVisible();
    await expect(page.getByText(/This board is too large to save/)).toBeVisible();
    await page.waitForTimeout(8_000);
    expect(sockets).toBe(before);
    expect(await liveElementIds(owner.api, diagram.id)).toHaveLength(1);

    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => board.elementIds()).toHaveLength(1);
    await board.waitUntilSaved();
    await board.drawRectangle(750, 420);
    await expect.poll(() => teammateBoard.elementIds()).toHaveLength(2);
    await board.waitUntilSaved();
    expect(sockets).toBe(before);
  });
});
