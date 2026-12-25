import { readFile } from "node:fs/promises";
import type { APIRequestContext, Page, TestInfo } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { createDiagram, createSnapshot, rectangle } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";

const PNG_DATA_URL = /^data:image\/png;base64,.{100}/;

async function openBoard(page: Page, request: APIRequestContext) {
  const diagram = await createDiagram(request, { elements: [rectangle("box")] });
  const board = new BoardPage(page);
  await board.open(diagram.id);
  await board.waitForEditorRole();
  await expect.poll(() => board.elementIds()).toEqual(["box"]);
  return { board, diagram };
}

async function download(page: Page, button: RegExp, testInfo: TestInfo) {
  const started = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const file = await started;
  const path = testInfo.outputPath(file.suggestedFilename());
  await file.saveAs(path);
  return readFile(path);
}

test.describe("Images of a diagram", () => {
  test("export as PNG and SVG", async ({ page, request }, testInfo) => {
    await openBoard(page, request);
    await page.getByTitle("Export", { exact: true }).click();

    const png = await download(page, /^PNG/, testInfo);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    expect([width, height]).toEqual([180, 120]);

    const svg = (await download(page, /^SVG/, testInfo)).toString();
    expect(svg).toContain('viewBox="0 0 180 120"');
    expect(svg).toContain("#a5d8ff");
  });

  test("are saved as the thumbnail of a template", async ({ page, request }) => {
    await openBoard(page, request);
    await page.getByTitle("Save as Template").click();
    await page.getByLabel("Title").fill("With thumbnail");

    const sent = page.waitForRequest((r) => r.url().endsWith("/api/templates"));
    await page.getByRole("button", { name: "Save Template" }).click();

    expect(((await sent).postDataJSON() as { thumbnail: string }).thumbnail).toMatch(PNG_DATA_URL);
    await expect(page.getByText("Template saved!")).toBeVisible();
  });

  test("are saved as the thumbnail of the diagram", async ({ page, request }) => {
    const { board } = await openBoard(page, request);

    const sent = page.waitForRequest((r) => r.url().endsWith("/thumbnail"));
    await board.drawRectangle(700, 400);

    expect(JSON.stringify((await sent).postDataJSON())).toContain("data:image/png;base64,");
  });

  test("preview a saved version", async ({ page, request }) => {
    const { diagram } = await openBoard(page, request);
    await createSnapshot(request, diagram.id, "First version");
    await page.getByTitle("Version History").click();
    await page.getByRole("button", { name: "First version" }).click();

    const preview = page.getByRole("dialog", { name: "Snapshot preview" });
    await expect(preview.locator("canvas")).toBeVisible();
  });
});
