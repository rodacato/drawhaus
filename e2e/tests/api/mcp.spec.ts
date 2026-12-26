import type { APIRequestContext } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";

async function mcpWithKey(api: APIRequestContext) {
  const key = await api.post("/api/api-keys", {
    data: { name: "mcp", workspaceId: await personalWorkspaceId(api) },
  });
  const { plainKey } = (await key.json()) as { plainKey: string };
  return async (name: string, args: object): Promise<string> => {
    const res = await api.post("http://localhost:4000/mcp", {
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
  await call("reply", { diagramId, threadId, message: "Yes, it is one now." });

  await expect(page.getByText("Yes, it is one now.")).toBeVisible();
  await expect(page.getByText(/^Agent of /)).toBeVisible();
});
