import type { Page, WebSocketRoute } from "@playwright/test";
import { test, expect, SIGNED_OUT } from "../../fixtures/test";
import { createDiagram, createShareLink, getDiagram, rectangle } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";

const LONG = "How a change reaches the other person before the server saves it to the database";

/** The buttons and tools of the editor that something of the page covers. */
const coveredTools = (page: Page) =>
  page.evaluate(() => {
    const tools = document.querySelectorAll<HTMLElement>(
      ".excalidraw [data-viewport-ui] :is(button, label)",
    );
    return [...tools].flatMap((tool) => {
      const { x, y, width, height } = tool.getBoundingClientRect();
      if (width === 0 || height === 0) return [];
      const top = document.elementFromPoint(x + width / 2, y + height / 2);
      const isFree = !top || !!top.closest(".excalidraw");
      return isFree ? [] : [tool.getAttribute("aria-label") ?? tool.title ?? tool.className];
    });
  });

test("the title covers no tool, at any width", async ({ page, request }) => {
  test.setTimeout(90_000);
  const { id } = await createDiagram(request, {
    title: LONG,
    elements: [rectangle("box", 400, 250)],
  });
  const board = new BoardPage(page);
  await board.open(id);
  await board.waitForEditorRole();
  const title = page.getByTitle(/click to rename/);
  // With a shape selected, the panel of styles is there too.
  const shape = await board.canvasPoint(480, 300);
  await page.mouse.click(shape.x, shape.y);

  for (const width of [1600, 1280, 1240, 1100, 844]) {
    await page.setViewportSize({ width, height: 800 });
    for (const panel of ["closed", "open"]) {
      await expect.poll(() => coveredTools(page), { message: `${width}, ${panel}` }).toEqual([]);
      await expect(title).toHaveAttribute("title", `${LONG} (click to rename)`);
      expect((await title.boundingBox())!.width).toBeGreaterThan(150);
      await page
        .getByTitle(/^Comments/)
        .first()
        .click();
    }
  }
});

test("a guest who edits can read the title and use every tool", async ({ page, request }) => {
  const { id } = await createDiagram(request, {
    title: LONG,
    elements: [rectangle("box", 400, 250)],
  });
  const token = await createShareLink(request, id, "editor");
  await page.goto(`/share/${token}`);
  await page.getByPlaceholder("Enter your name to join").fill("A guest with a very long name");
  await page.getByRole("button", { name: "Join Session" }).click();
  const title = page.getByTitle(LONG);
  await expect(title).toBeVisible();
  await expect(page.locator(".excalidraw [data-viewport-ui] button").first()).toBeVisible();

  for (const width of [1280, 1184, 1100, 844]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => coveredTools(page), { message: `${width}` }).toEqual([]);
    const box = (await title.locator("..").boundingBox())!;
    expect(box.width).toBeGreaterThan(250);
  }
});

test("a new title shows on the open board and on the share page", async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(90_000);
  const { id } = await createDiagram(request, { title: "Before" });
  const token = await createShareLink(request, id, "viewer");
  const board = new BoardPage(page);
  await board.open(id);
  await board.waitForEditorRole();
  const guest = await (await browser.newContext({ storageState: SIGNED_OUT })).newPage();
  let online = true;
  const sockets: WebSocketRoute[] = [];
  await guest.routeWebSocket(/\/socket\.io\//, (ws) => {
    if (!online) return ws.close();
    ws.connectToServer();
    sockets.push(ws);
  });
  await guest.goto(`/share/${token}`);
  await guest.getByRole("button", { name: "View Diagram" }).click();
  await expect(guest.getByText("View only", { exact: true })).toBeVisible();
  const rename = (title: string) => request.patch(`/api/diagrams/${id}`, { data: { title } });
  const title = page.getByTitle(/click to rename/);

  await rename("After");
  await expect(guest.getByText("After", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(title).toHaveText("After");

  // Opening the box and leaving it does not bring the old title back.
  await title.click();
  await rename("Later");
  await expect(guest.getByText("Later", { exact: true })).toBeVisible();
  await page.locator("input:focus").press("Enter");
  await expect(title).toHaveText("Later");
  expect((await getDiagram(request, id)).title).toBe("Later");

  // What the person writes wins.
  await title.click();
  await page.locator("input:focus").fill("Mine");
  await rename("Theirs");
  await expect(guest.getByText("Theirs", { exact: true })).toBeVisible();
  await page.locator("input:focus").press("Enter");
  await expect(guest.getByText("Mine", { exact: true })).toBeVisible();

  // A guest who was away sees it on the way back.
  const badge = new BoardPage(guest).connectionBadge;
  online = false;
  await Promise.all(sockets.map((ws) => ws.close()));
  await expect(badge).toBeVisible({ timeout: 30_000 });
  await rename("While away");
  online = true;
  await expect(badge).toHaveCount(0, { timeout: 30_000 });
  await expect(guest.getByText("While away", { exact: true })).toBeVisible();
  await guest.context().close();
});
