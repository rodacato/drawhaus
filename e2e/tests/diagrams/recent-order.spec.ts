import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";

test("a board goes first in Recent when a person draws on it", async ({ page, request }) => {
  const workspaceId = await personalWorkspaceId(request);
  const ids: string[] = [];
  for (const title of ["Older board", "Newer board"]) {
    const res = await request.post("/api/diagrams", { data: { title, workspaceId } });
    ids.push(((await res.json()) as { diagram: { id: string } }).diagram.id);
  }

  const board = new BoardPage(page);
  await board.open(ids[0]);
  await board.waitForEditorRole();
  await board.drawRectangle(450, 450);
  await board.waitUntilSaved();

  const res = await request.get("/api/diagrams");
  const { diagrams } = (await res.json()) as { diagrams: { id: string }[] };
  expect(diagrams.map(({ id }) => id).filter((id) => ids.includes(id))).toEqual(ids);
});
