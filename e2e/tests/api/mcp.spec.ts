import type { APIRequestContext } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { API_URL } from "../../support/ports";

async function createKey(api: APIRequestContext, readOnly = false): Promise<string> {
  const key = await api.post("/api/api-keys", {
    data: { name: "mcp", workspaceId: await personalWorkspaceId(api), readOnly },
  });
  return ((await key.json()) as { plainKey: string }).plainKey;
}

async function mcpWithKey(api: APIRequestContext) {
  const plainKey = await createKey(api);
  return async (name: string, args: object): Promise<string> => {
    const res = await api.post(`${API_URL}/mcp`, {
      headers: {
        Authorization: `Bearer ${plainKey}`,
        Accept: "application/json, text/event-stream",
      },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    const { result } = (await res.json()) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(result.isError, result.content[0].text).toBeFalsy();
    return result.content[0].text;
  };
}

test("an agent sees over MCP what a person draws on its diagram", async ({ page, request }) => {
  const call = await mcpWithKey(request);
  const drawn = await call("draw", { title: "Login", mermaid: "flowchart LR\n web --> api" });
  const diagramId = /id: (\S+)/.exec(drawn)![1];

  const board = new BoardPage(page);
  await board.open(diagramId);
  await board.waitForEditorRole();
  await expect.poll(() => board.elementIds()).toEqual(expect.arrayContaining(["web", "api"]));
  await board.drawRectangle(450, 450);
  await board.waitUntilSaved();

  const seen = await call("view", { diagramId });
  expect(seen).toContain('"web" [web] -> "api" [api]');
  expect(seen).toMatch(/- \(no text\) \[[^\]]+\]: rectangle/);
});

test("a person comments on a shape, and the answer of the agent appears on the open board", async ({
  page,
  request,
}) => {
  const call = await mcpWithKey(request);
  const drawn = await call("draw", { title: "Login", mermaid: "flowchart LR\n web --> api" });
  const diagramId = /id: (\S+)/.exec(drawn)![1];
  const board = new BoardPage(page);
  await board.open(diagramId);
  await board.waitForEditorRole();
  await request.post(`/api/diagrams/${diagramId}/comments`, {
    data: { elementId: "api", body: "Should this be a queue?" },
  });

  const seen = await call("view", { diagramId });
  const threadId = /- thread (\S+), about "api" \[api\]/.exec(seen)![1];
  await page.getByTitle(/^Comments/).click();
  await expect(page.getByText("Should this be a queue?")).toBeVisible();
  await expect(page.getByRole("button", { name: "api", exact: true })).toBeVisible();
  await call("reply", { diagramId, threadId, message: "Yes, it is one now." });

  await expect(page.getByText("Yes, it is one now.")).toBeVisible();
  await expect(page.getByText(/^Agent of /)).toBeVisible();
});

test("an edit of an agent leaves what a person moved where it is", async ({ page, request }) => {
  const call = await mcpWithKey(request);
  const drawn = await call("draw", { title: "Login", mermaid: "flowchart LR\n web --> api" });
  const diagramId = /id: (\S+)/.exec(drawn)![1];
  const board = new BoardPage(page);
  await board.open(diagramId);
  await board.waitForEditorRole();
  await board.drawRectangle(500, 450);
  await board.waitUntilSaved();
  const own = (await board.elements()).find(
    (el) => el.type === "rectangle" && el.id.length === 21,
  )!;

  await call("edit", {
    diagramId,
    nodes: [{ id: "db", label: "Postgres", kind: "database" }],
    edges: [
      { from: "api", to: "db", label: "SQL" },
      { from: own.id, to: "db" },
    ],
  });

  await expect.poll(() => board.elementIds()).toEqual(expect.arrayContaining(["db", "api->db"]));
  const kept = (await board.elements()).find((el) => el.id === own.id)!;
  expect([kept.x, kept.y, kept.width, kept.height]).toEqual([own.x, own.y, own.width, own.height]);
});

test("an edit of an agent keeps what the person has not saved yet", async ({ page, request }) => {
  const call = await mcpWithKey(request);
  const drawn = await call("draw", { title: "Login", mermaid: "flowchart LR\n web --> api" });
  const diagramId = /id: (\S+)/.exec(drawn)![1];
  const board = new BoardPage(page);
  await board.open(diagramId);
  await board.waitForEditorRole();
  const before = await board.elementIds();
  await board.drawRectangle(500, 450);
  const own = (await board.elementIds()).find((id) => !before.includes(id))!;

  await Promise.all([
    call("edit", { diagramId, nodes: [{ id: "db", label: "Postgres" }], remove: ["web"] }),
    call("edit", { diagramId, nodes: [{ id: "queue", label: "Jobs" }] }),
  ]);

  await expect.poll(() => board.elementIds()).toEqual(expect.arrayContaining([own, "db", "queue"]));
  expect(await board.elementIds()).not.toContain("web");
  await board.waitUntilSaved();
  await page.reload();
  await board.waitForCanvas();
  await expect.poll(() => board.elementIds()).toEqual(expect.arrayContaining([own, "db"]));
  expect(await board.elementIds()).not.toContain("web");
});

test("an agent puts a board in a folder, and a panel with a read-only key shows it", async ({
  request,
}) => {
  const name = `Control Rod ${Date.now()}`;
  const workspaceId = await personalWorkspaceId(request);
  await request.post("/api/folders", { data: { name, workspaceId } });
  const call = await mcpWithKey(request);
  const drawn = await call("draw", { title: "Loose", mermaid: "flowchart LR\n web --> api" });
  const diagramId = /id: (\S+)/.exec(drawn)![1];
  await request.post(`/api/diagrams/${diagramId}/comments`, {
    data: { elementId: "api", body: "Should this be a queue?" },
  });

  await call("edit", { diagramId, folder: name });

  expect(await call("find", {})).toContain(
    `- Folder "${name}": 1 diagram · 1 changed in the last 7 days · 1 comment waits for an agent`,
  );
  const headers = {
    Authorization: `Bearer ${await createKey(request, true)}`,
    "X-Drawhaus-Client": "panel",
  };
  const panel = await request.get(`${API_URL}/v1/workspace`, { headers });
  const { data } = (await panel.json()) as { data: { folders: { name: string }[] } };
  expect(data.folders.find((folder) => folder.name === name)).toMatchObject({
    diagrams: 1,
    waiting: { person: 0, agent: 1 },
    latest: { id: diagramId, title: "Loose" },
  });
  const refused = await request.delete(`${API_URL}/v1/diagrams/${diagramId}`, { headers });
  expect(refused.status()).toBe(403);
});
