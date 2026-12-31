import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { API_URL } from "../../support/ports";
import type { APIRequestContext } from "@playwright/test";

async function recent(request: APIRequestContext, ids: string[]) {
  const res = await request.get("/api/diagrams");
  const { diagrams } = (await res.json()) as { diagrams: { id: string }[] };
  return diagrams.map(({ id }) => id).filter((id) => ids.includes(id));
}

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

  expect(await recent(request, ids)).toEqual(ids);
});

const agentBoards: Record<string, { mermaid?: string; nodes?: object[]; edited?: boolean }> = {
  "a flowchart": { mermaid: "flowchart LR\n web[Web site] -->|asks| api[(Database)]" },
  "an entity diagram": { mermaid: "erDiagram\n USER ||--o{ ORDER : places" },
  "an edited board": { nodes: [{ id: "web", label: "Web site" }], edited: true },
};

for (const [kind, { edited, ...drawing }] of Object.entries(agentBoards)) {
  test(`${kind} of an agent stays where it was in Recent when a person only looks at it`, async ({
    page,
    request,
  }) => {
    const workspaceId = await personalWorkspaceId(request);
    const created = await request.post("/api/api-keys", { data: { name: "recent", workspaceId } });
    const { plainKey } = (await created.json()) as { plainKey: string };
    const Authorization = `Bearer ${plainKey}`;
    const ids: string[] = [];
    for (const title of ["Older drawing", "Newer drawing"]) {
      const res = await request.post(`${API_URL}/v1/draw`, {
        headers: { Authorization, "X-Drawhaus-Client": "e2e" },
        data: { title, ...drawing },
      });
      const { id } = ((await res.json()) as { data: { id: string } }).data;
      ids.push(id);
      if (!edited) continue;
      const change = [{ id: "web", label: "Web app" }];
      const answer = await request.post(`${API_URL}/mcp`, {
        headers: { Authorization, Accept: "application/json, text/event-stream" },
        data: {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "edit", arguments: { diagramId: id, change } },
        },
      });
      expect(await answer.text()).not.toContain('"isError":true');
    }

    const board = new BoardPage(page);
    // The second time, the board already has what the editor saved the first time.
    for (let visit = 0; visit < 2; visit++) {
      await board.open(ids[0]);
      await board.waitForEditorRole();
      await page.getByTitle("Go to Dashboard").click();
      await page.waitForURL(/dashboard/);
    }

    expect(await recent(request, ids)).toEqual([ids[1], ids[0]]);
  });
}
