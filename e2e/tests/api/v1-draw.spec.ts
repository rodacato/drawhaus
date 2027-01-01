import type { APIRequestContext } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { API_URL } from "../../support/ports";

async function drawWithKey(api: APIRequestContext) {
  const key = await api.post("/api/api-keys", {
    data: { name: "draw", workspaceId: await personalWorkspaceId(api) },
  });
  const { plainKey } = (await key.json()) as { plainKey: string };
  return async (data: object) => {
    const res = await api.post(`${API_URL}/v1/draw`, {
      headers: { Authorization: `Bearer ${plainKey}`, "X-Drawhaus-Client": "e2e" },
      data,
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    return ((await res.json()) as { data: { id: string } }).data;
  };
}

test("an agent draws a graph and redraws it on a board that is open", async ({ page, request }) => {
  const draw = await drawWithKey(request);
  const web = { id: "web", label: "Web app", kind: "frontend" };
  const api = { id: "api", label: "API", kind: "backend", group: "Server" };
  const { id } = await draw({ title: "Services", nodes: [web, api], edges: [] });

  const board = new BoardPage(page);
  await board.open(id);
  await board.waitForEditorRole();
  await expect.poll(() => board.elementIds()).toEqual(expect.arrayContaining(["web", "api"]));

  await draw({
    diagramId: id,
    nodes: [web, api, { id: "db", label: "Postgres", kind: "database", group: "Server" }],
    edges: [
      { from: "web", to: "api", label: "REST" },
      { from: "api", to: "db" },
    ],
  });

  await expect
    .poll(() => board.elementIds())
    .toEqual(expect.arrayContaining(["web", "api", "db", "web->api", "api->db"]));
  await page.getByTitle("Version History").click();
  await expect(page.getByText("Before an agent's change", { exact: true })).toBeVisible();
});
