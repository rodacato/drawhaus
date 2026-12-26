import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { rectangle } from "../../fixtures/api";
import { sharedBoard } from "../../support/team";

const palette = (page: Page) => page.locator(".command-palette-dialog");

async function find(page: Page, text: string) {
  await page.keyboard.press("ControlOrMeta+/");
  await palette(page).getByRole("textbox").fill(text);
}

async function run(page: Page, text: string) {
  await find(page, text);
  await palette(page).getByText(text, { exact: true }).click();
  await expect(palette(page)).toHaveCount(0);
}

test("the palette reaches the panels of the board, and a viewer only what they may do", async ({
  createUser,
  openAs,
}) => {
  const { diagram, ownerBoard, teammateBoard } = await sharedBoard(
    { createUser, openAs },
    {
      title: "Palette",
      elements: [rectangle("shape", 500, 250, 160, 100)],
      teammateRole: "viewer",
    },
  );
  await ownerBoard.open(diagram.id);
  await ownerBoard.waitForEditorRole();
  const { page } = ownerBoard;
  const panel = (name: string) => page.getByRole("complementary", { name, exact: true });

  for (const name of ["Version history", "Import from code", "Save as template"]) {
    await run(page, name);
    await expect(panel(name)).toBeVisible();
  }
  await run(page, "Share and collaborate");
  await expect(panel("Share and collaborate")).toBeVisible();

  await run(page, "Export image...");
  await expect(panel("Export")).toBeVisible();
  await run(page, "Comments");
  await expect(page.getByPlaceholder(/comment/i).first()).toBeVisible();

  await page.getByRole("button", { name: /search actions/i }).click();
  await palette(page).getByRole("textbox").fill("earlier versions");
  await expect(palette(page).getByText("Version history", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await find(page, "text to diagram");
  await expect(palette(page).getByText("Text to diagram...")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await teammateBoard.open(diagram.id);
  await expect(teammateBoard.viewMode).toBeVisible();
  const viewer = teammateBoard.page;
  await viewer.keyboard.press("ControlOrMeta+/");
  await expect(palette(viewer).getByText("Comments", { exact: true })).toBeVisible();
  for (const name of ["Version history", "Import from code", "Save as template"]) {
    await expect(palette(viewer).getByText(name, { exact: true })).toHaveCount(0);
  }
});
