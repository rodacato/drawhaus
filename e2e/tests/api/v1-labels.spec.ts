import type { APIRequestContext } from "@playwright/test";
import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { API_URL } from "../../support/ports";

// Vite does not proxy /v1, so these requests go straight to the backend.
const V1_DIAGRAMS = `${API_URL}/v1/diagrams`;

async function createThroughV1(api: APIRequestContext, elements: unknown[]): Promise<string> {
  const key = await api.post("/api/api-keys", {
    data: { name: "E2E labels", workspaceId: await personalWorkspaceId(api) },
  });
  const { plainKey } = (await key.json()) as { plainKey: string };
  const created = await api.post(V1_DIAGRAMS, {
    headers: { Authorization: `Bearer ${plainKey}`, "X-Drawhaus-Client": "e2e/1.0" },
    data: { title: "Labels", elements },
  });
  expect(created.status()).toBe(201);
  return ((await created.json()) as { data: { id: string } }).data.id;
}

test.describe("Labels sent to /v1", () => {
  test("open as text that is still there once after an edit and a reload", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const id = await createThroughV1(request, [
      {
        id: "api",
        type: "rectangle",
        x: 0,
        y: 0,
        width: 180,
        height: 80,
        label: { text: "API" },
      },
      {
        id: "db",
        type: "ellipse",
        x: 400,
        y: 0,
        width: 180,
        height: 80,
        label: { text: "Postgres" },
      },
      {
        id: "query",
        type: "arrow",
        x: 180,
        y: 40,
        width: 220,
        height: 0,
        points: [
          [0, 0],
          [220, 0],
        ],
        label: { text: "queries" },
      },
    ]);
    const board = new BoardPage(page);
    const texts = async () =>
      (await board.elements())
        .filter((e) => e.type === "text")
        .map((e) => e.text)
        .sort();

    await board.open(id);
    await board.waitForEditorRole();
    await expect.poll(texts).toEqual(["API", "Postgres", "queries"]);

    await board.drawRectangle(450, 450);
    await board.waitUntilSaved();
    await page.reload();
    await board.waitForCanvas();

    await expect.poll(texts).toEqual(["API", "Postgres", "queries"]);
  });
});
