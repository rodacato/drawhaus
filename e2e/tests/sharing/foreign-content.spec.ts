import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { createDiagram, createShareLink, getDiagram, rectangle } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { liveSceneIds } from "../../support/scene";

const HTML = "<h1>Not from Drawhaus</h1>";
const framed = (id: string, generationData: object) => ({
  ...rectangle(id, 100, 100, 300, 200),
  type: "iframe",
  customData: { generationData },
});
const video = {
  ...rectangle("video", 450, 100, 300, 200),
  type: "embeddable",
  link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
};

async function expectNoForeignContent(page: Page) {
  await expect.poll(() => liveSceneIds(page), { timeout: 30_000 }).toContain("done");
  await expect(page.locator("iframe.excalidraw__embeddable").first()).toBeAttached();
  const documents = await page
    .locator("iframe.excalidraw__embeddable")
    .evaluateAll((frames) => frames.map((frame) => frame.getAttribute("srcdoc") ?? ""));
  expect(documents.join("\n")).not.toContain("Not from Drawhaus");
}

test("a board does not show the HTML that an element brings", async ({ page, request }) => {
  test.setTimeout(90_000);
  const { id } = await createDiagram(request, {
    title: "Foreign HTML",
    elements: [
      framed("done", { status: "done", html: HTML }),
      framed("failed", { status: "error", message: HTML }),
      { ...rectangle("odd", 600, 100), customData: "x" },
    ],
  });
  const token = await createShareLink(request, id, "viewer");

  await page.goto(`/board/${id}`);
  await expectNoForeignContent(page);
  await page.goto(`/embed/${token}`);
  await expectNoForeignContent(page);
});

test("a pasted element does not bring its HTML", async ({ page, request }) => {
  const { id } = await createDiagram(request, { title: "Paste", elements: [] });
  const board = new BoardPage(page);
  await board.open(id);
  await board.waitForEditorRole();
  const pasted = {
    type: "excalidraw/clipboard",
    elements: [framed("pasted", { status: "done", html: HTML })],
  };

  // The editor only takes a paste when the canvas has the focus and is under the pointer.
  await page.mouse.click(700, 400);
  await page.evaluate((text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
  }, JSON.stringify(pasted));

  const frame = page.locator("iframe.excalidraw__embeddable");
  await expect(frame).toBeAttached();
  await expect(frame).not.toHaveAttribute("srcdoc", /Not from Drawhaus/);
  await expect
    .poll(async () => JSON.stringify((await getDiagram(request, id)).elements), { timeout: 20_000 })
    .toContain('"iframe"');
  expect(JSON.stringify((await getDiagram(request, id)).elements)).not.toContain("Not from");
});

test("an embed that changes to a site out of the list is not loaded", async ({ page, request }) => {
  await page.route(/youtube|example\.com/, (route) => route.fulfill({ body: "stub" }));
  const { id } = await createDiagram(request, { title: "Embeds", elements: [video] });
  await page.goto(`/board/${id}`);
  const frame = page.locator("iframe.excalidraw__embeddable");
  await expect(frame).toHaveAttribute("src", /youtube\.com\/embed/, { timeout: 30_000 });

  await page.evaluate(() => {
    type Canvas = {
      getSceneElements(): { version: number }[];
      updateScene(scene: { elements: object[] }): void;
    };
    const canvas = (window as unknown as { drawhausCanvas: Canvas }).drawhausCanvas;
    const elements = canvas
      .getSceneElements()
      .map((el) => ({ ...el, link: "https://example.com/login", version: el.version + 1 }));
    canvas.updateScene({ elements });
  });

  await expect(page.getByText("This site cannot be shown on a board.")).toBeVisible();
  await expect(frame).toHaveCount(0);
});
