import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { rectangle } from "../../fixtures/api";
import { viewport } from "../../support/scene";
import { sharedBoard } from "../../support/team";
import type { BoardPage } from "../../pages/board.page";

const BOX = { x: 500, y: 250, width: 160, height: 100 };

/** Where a point of the drawing is on the screen of a person. */
async function onScreen(board: BoardPage, x: number, y: number) {
  const { scrollX, scrollY, zoom } = await viewport(board.page);
  return board.canvasPoint((x + scrollX) * zoom, (y + scrollY) * zoom);
}

/** The pixels around a point of the screen, to see that something was drawn there. */
function around(page: Page, point: { x: number; y: number }) {
  return page.screenshot({
    clip: { x: Math.round(point.x) - 4, y: Math.round(point.y) - 4, width: 24, height: 24 },
  });
}

test("a cursor points at the same place of the drawing with another zoom and scroll", async ({
  createUser,
  openAs,
}) => {
  const { diagram, ownerBoard, teammateBoard } = await sharedBoard(
    { createUser, openAs },
    { title: "Pointing", elements: [rectangle("box", BOX.x, BOX.y, BOX.width, BOX.height)] },
  );
  await ownerBoard.open(diagram.id);
  await teammateBoard.open(diagram.id);
  await teammateBoard.waitForEditorRole();
  await ownerBoard.waitForEditorRole();

  await teammateBoard.page.setViewportSize({ width: 1000, height: 640 });
  await teammateBoard.page.evaluate(() => {
    const canvas = (window as unknown as { drawhausCanvas: { updateScene(scene: unknown): void } })
      .drawhausCanvas;
    canvas.updateScene({ appState: { scrollX: 60, scrollY: 120, zoom: { value: 0.7 } } });
  });
  await expect.poll(async () => (await viewport(teammateBoard.page)).zoom).toBe(0.7);

  const target = { x: BOX.x + 300, y: BOX.y + 200 };
  const seen = await onScreen(teammateBoard, target.x, target.y);
  const before = await around(teammateBoard.page, seen);

  const from = await onScreen(ownerBoard, target.x, target.y);
  await ownerBoard.page.mouse.move(from.x - 30, from.y - 30);
  await ownerBoard.page.mouse.move(from.x, from.y, { steps: 5 });

  const untouched = async () => (await around(teammateBoard.page, seen)).equals(before);
  await expect.poll(untouched).toBe(false);

  await ownerBoard.page.mouse.move(from.x + 200, from.y, { steps: 5 });
  await expect.poll(untouched).toBe(true);
});

test("a teammate sees what is selected, and can follow from the list of people", async ({
  createUser,
  openAs,
}) => {
  const { owner, diagram, ownerBoard, teammateBoard } = await sharedBoard(
    { createUser, openAs },
    { title: "Selecting", elements: [rectangle("box", BOX.x, BOX.y, BOX.width, BOX.height)] },
  );
  await ownerBoard.open(diagram.id);
  await teammateBoard.open(diagram.id);
  await ownerBoard.waitForEditorRole();
  await teammateBoard.waitForEditorRole();

  const edge = await onScreen(ownerBoard, BOX.x, BOX.y + BOX.height / 2);
  await ownerBoard.page.mouse.click(edge.x, edge.y);

  const selectedByOwner = () =>
    teammateBoard.page.evaluate((ownerId) => {
      const { drawhausCanvas } = window as unknown as {
        drawhausCanvas: {
          getAppState(): {
            collaborators: Map<string, { selectedElementIds: Record<string, true> }>;
          };
        };
      };
      const shown = drawhausCanvas.getAppState().collaborators.get(ownerId);
      return Object.keys(shown?.selectedElementIds ?? {});
    }, owner.id);
  await expect.poll(selectedByOwner).toEqual(["box"]);

  await teammateBoard.excalidraw.locator(".UserList .Avatar").first().click();
  await expect(teammateBoard.page.getByText(/Following/)).toBeVisible();
});
