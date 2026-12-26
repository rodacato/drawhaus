import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { createDiagram, createShareLink } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

type Canvas = { getFiles(): Record<string, { dataURL: string }> };

const imagesOn = (page: Page) =>
  page.evaluate(() => {
    const canvas = (window as unknown as { drawhausCanvas?: Canvas }).drawhausCanvas;
    return Object.values(canvas?.getFiles() ?? {}).map((file) => file.dataURL);
  });

async function dropImage(board: BoardPage) {
  const { x, y } = await board.canvasPoint(500, 300);
  const dataTransfer = await board.page.evaluateHandle((png) => {
    const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "dot.png", { type: "image/png" }));
    return transfer;
  }, PNG);
  await board.excalidraw.dispatchEvent("drop", { dataTransfer, clientX: x, clientY: y });
}

test("an image dropped on a board shows for everyone who opens it", async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(120_000);
  const { id } = await createDiagram(request, { title: "Images" });
  const token = await createShareLink(request, id, "viewer");
  const board = new BoardPage(page);
  await board.open(id);
  await board.waitForEditorRole();

  const other = await browser.newContext({ storageState: await page.context().storageState() });
  const openPage = await other.newPage();
  await new BoardPage(openPage).open(id);

  await dropImage(board);
  await expect.poll(() => board.elementIds()).toHaveLength(1);
  await board.waitUntilSaved();
  const [placed] = await imagesOn(page);
  expect(placed).toMatch(/^data:image\/png;base64,/);

  await expect.poll(() => imagesOn(openPage), { timeout: 15_000 }).toEqual([placed]);
  await other.close();

  await page.reload();
  await board.waitForCanvas();
  await expect.poll(() => imagesOn(page), { timeout: 15_000 }).toEqual([placed]);

  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const embed = await visitor.newPage();
  await embed.goto(`/embed/${token}`);
  await expect.poll(() => imagesOn(embed), { timeout: 30_000 }).toEqual([placed]);
  await embed.goto(`/share/${token}`);
  await embed.getByPlaceholder("Enter your name to join").fill("Guest");
  await embed.getByRole("button", { name: "View Diagram" }).click();
  await expect.poll(() => imagesOn(embed), { timeout: 30_000 }).toEqual([placed]);
  await visitor.close();

  const copy = await request.post(`/api/diagrams/${id}/duplicate`);
  const { diagram } = (await copy.json()) as { diagram: { id: string } };
  await board.open(diagram.id);
  await expect.poll(() => imagesOn(page), { timeout: 15_000 }).toEqual([placed]);
});

test("an old version and an imported file keep their images", async ({
  page,
  request,
  context,
}) => {
  test.setTimeout(120_000);
  const dataURL = `data:image/png;base64,${PNG}`;
  const image = { id: "i1", type: "image", fileId: "f1", x: 400, y: 300, width: 80, height: 80 };
  const document = {
    type: "excalidraw",
    version: 2,
    elements: [{ ...image, status: "saved", scale: [1, 1], version: 1, versionNonce: 1 }],
    files: { f1: { id: "f1", mimeType: "image/png", dataURL, created: 1 } },
  };
  await page.goto("/dashboard");
  await page.locator('input[type="file"]').setInputFiles({
    name: "With image.excalidraw",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(document)),
  });
  await page.waitForURL(/\/board\//);
  const board = new BoardPage(page);
  await board.waitForCanvas();
  await expect.poll(() => imagesOn(page), { timeout: 15_000 }).toEqual([dataURL]);

  const id = page.url().split("/").pop()!;
  const version = await request.post(`/api/diagrams/${id}/snapshots`, { data: { name: "First" } });
  expect(version.ok(), await version.text()).toBeTruthy();
  await page
    .getByTitle(/history|versions?/i)
    .first()
    .click();
  await page.getByTitle("Click to preview").first().click();
  const opened = context.waitForEvent("page");
  await page.getByRole("button", { name: "Open as new diagram" }).click();
  const copy = await opened;
  await copy.waitForURL(/\/board\//, { timeout: 15_000 });
  expect(copy.url()).not.toBe(page.url());
  await expect.poll(() => imagesOn(copy), { timeout: 30_000 }).toEqual([dataURL]);
});
