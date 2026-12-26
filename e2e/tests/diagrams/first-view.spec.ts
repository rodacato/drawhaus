import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { createDiagram, createShareLink, rectangle } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { liveSceneIds, viewport } from "../../support/scene";

const wide = [rectangle("first", 0, 0), rectangle("last", 2400, 900)];

/** Where the drawing of `wide` falls inside the canvas. */
async function drawingOn(page: Page) {
  await expect.poll(() => liveSceneIds(page), { timeout: 30_000 }).toEqual(["first", "last"]);
  const { scrollX, scrollY, zoom } = await viewport(page);
  const canvas = (await new BoardPage(page).interactiveCanvas.boundingBox())!;
  const end = { x: (2560 + scrollX) * zoom, y: (1000 + scrollY) * zoom };
  return { left: scrollX * zoom, top: scrollY * zoom, ...end, zoom, canvas };
}

async function expectAllInView(page: Page, below: number) {
  await expect(async () => {
    const { left, top, x, y, zoom, canvas } = await drawingOn(page);
    expect(zoom).toBeLessThan(1);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(canvas.width);
    expect(top + canvas.y).toBeGreaterThanOrEqual(below);
    expect(y).toBeLessThanOrEqual(canvas.height);
  }).toPass({ timeout: 10_000 });
}

test("a board that nobody has moved opens with all of it in view", async ({ page, request }) => {
  test.setTimeout(90_000);
  const { id } = await createDiagram(request, { title: "Wide", elements: wide, appState: {} });
  const token = await createShareLink(request, id, "viewer");

  await page.goto(`/board/${id}`);
  const status = (await page.getByText("Ready", { exact: true }).boundingBox())!;
  await expectAllInView(page, status.y + status.height);

  await page.goto(`/embed/${token}`);
  await expectAllInView(page, 0);

  await page.goto(`/share/${token}`);
  await page.getByRole("button", { name: "View Diagram" }).click();
  const label = (await page.getByText("View only", { exact: true }).boundingBox())!;
  await expectAllInView(page, label.y + label.height);

  // The bar goes below the toolbar on a phone, also when it lies on its side.
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect(page.getByText("View only", { exact: true })).toBeVisible();
    await expect.poll(() => liveSceneIds(page), { timeout: 30_000 }).toHaveLength(2);
    const phoneLabel = (await page.getByText("View only", { exact: true }).boundingBox())!;
    await expectAllInView(page, phoneLabel.y + phoneLabel.height);
  }
});

test("a tall drawing opens above the tools of a phone, however late the role arrives", async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  // The tools at the bottom only show once the server says that this person can edit.
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((message) => setTimeout(() => ws.send(message), 700));
  });
  const elements = [rectangle("first", 0, 0), rectangle("last", 200, 1700)];
  const { id } = await createDiagram(request, { title: "Tall", elements, appState: {} });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/board/${id}`);

  const tools = page.locator('[data-viewport-ui="bottom"]');
  await expect(tools).toBeVisible({ timeout: 30_000 });
  const { scrollY, zoom } = await viewport(page);
  const canvas = (await new BoardPage(page).interactiveCanvas.boundingBox())!;
  const end = canvas.y + (1800 + scrollY) * zoom;
  expect(end).toBeLessThanOrEqual((await tools.boundingBox())!.y);
});

test("a small drawing is not made larger", async ({ page, request }) => {
  const elements = [rectangle("first", 0, 0), rectangle("last", 200, 0)];
  const { id } = await createDiagram(request, { title: "Small", elements, appState: {} });
  await page.goto(`/board/${id}`);
  await expect.poll(() => liveSceneIds(page), { timeout: 30_000 }).toHaveLength(2);
  await expect.poll(async () => (await viewport(page)).scrollX, { timeout: 30_000 }).not.toBe(0);
  expect((await viewport(page)).zoom).toBe(1);
});

test("a board keeps the view that it was saved with", async ({ page, request }) => {
  const appState = { scrollX: -50, scrollY: 30, zoom: { value: 2 } };
  const { id } = await createDiagram(request, { title: "Saved", elements: wide, appState });
  await page.goto(`/board/${id}`);
  await drawingOn(page);
  expect(await viewport(page)).toEqual({ scrollX: -50, scrollY: 30, zoom: 2 });
});
