import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { createDiagram, rectangle } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";

type Canvas = { updateScene(scene: { appState: object }): void };

/** Its first point is on the right and it goes to the left, so its box starts before its `x`. */
const arrow = {
  ...rectangle("arrow"),
  type: "arrow",
  x: 500,
  y: 400,
  width: 300,
  height: 100,
  points: [
    [0, 0],
    [-300, 100],
  ],
};
const box = { ...rectangle("box"), x: 200, y: 150, width: 160, height: 100 };

const setView = (page: Page, zoom: number) =>
  page.evaluate((value) => {
    const canvas = (window as unknown as { drawhausCanvas: Canvas }).drawhausCanvas;
    canvas.updateScene({ appState: { scrollX: 40, scrollY: 60, zoom: { value } } });
  }, zoom);

async function center(page: Page, title: string) {
  const area = (await page.getByTitle(title).boundingBox())!;
  return { x: area.x + area.width / 2, y: area.y + area.height / 2 };
}

test("comment markers stay on their element, and a click centers it", async ({ page, request }) => {
  test.setTimeout(90_000);
  const { id } = await createDiagram(request, { title: "Markers", elements: [box, arrow] });
  const comment = (elementId: string, body: string) =>
    request.post(`/api/diagrams/${id}/comments`, { data: { elementId, body } });
  await comment("box", "One");
  await comment("arrow", "Two");
  await comment("arrow", "Three");
  const board = new BoardPage(page);
  await board.open(id);
  await expect(page.getByTitle("1 comment", { exact: true })).toBeVisible();

  const expectOnCorner = async (title: string, x: number, y: number, zoom: number) => {
    await expect(async () => {
      const corner = await board.canvasPoint((x + 40) * zoom, (y + 60) * zoom);
      const marker = await center(page, title);
      expect(Math.abs(marker.x - corner.x), `${title} x at ${zoom}`).toBeLessThan(4);
      expect(Math.abs(marker.y - corner.y), `${title} y at ${zoom}`).toBeLessThan(4);
    }).toPass({ timeout: 3_000 });
  };
  const expectMarkers = async () => {
    for (const zoom of [0.5, 1, 1.5]) {
      await setView(page, zoom);
      await expectOnCorner("1 comment", 360, 150, zoom);
      await expectOnCorner("2 comments", 500, 400, zoom);
    }
  };
  await expectMarkers();
  await page.getByTitle("Export", { exact: true }).click();
  await expectMarkers();

  await setView(page, 2);
  await expectOnCorner("2 comments", 500, 400, 2);
  await page.getByTitle("2 comments", { exact: true }).focus();
  await expectOnCorner("1 comment", 360, 150, 2);

  for (const zoom of [0.5, 1, 2]) {
    await setView(page, zoom);
    await page.getByTitle("1 comment", { exact: true }).click();
    await expect(page.getByRole("heading", { name: "Comments" })).toBeVisible();
    await expect(async () => {
      const canvas = (await board.interactiveCanvas.boundingBox())!;
      const marker = await center(page, "1 comment");
      expect(Math.abs(marker.x - 80 * zoom - (canvas.x + canvas.width / 2))).toBeLessThan(4);
      expect(Math.abs(marker.y + 50 * zoom - (canvas.y + canvas.height / 2))).toBeLessThan(4);
    }).toPass({ timeout: 3_000 });
    // The board keeps the element centered while the panels move, for 400 ms.
    await page.waitForTimeout(500);
    await page
      .getByTitle(/^Comments/)
      .first()
      .click();
  }
});
