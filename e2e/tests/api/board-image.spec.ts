import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";
import { API_URL } from "../../support/ports";

test("a diagram drawn through the API has a thumbnail before anybody opens it", async ({
  page,
  request,
}) => {
  const created = await request.post("/api/api-keys", {
    data: { name: "images", workspaceId: await personalWorkspaceId(request) },
  });
  const { plainKey } = (await created.json()) as { plainKey: string };
  const headers = { Authorization: `Bearer ${plainKey}`, "X-Drawhaus-Client": "e2e" };
  const title = `Drawn by an agent ${Date.now()}`;
  const drawn = await request.post(`${API_URL}/v1/draw`, {
    headers,
    data: { title, mermaid: "flowchart LR\n web --> api" },
  });
  const { data } = (await drawn.json()) as { data: { id: string } };

  const image = await request.get(`${API_URL}/v1/diagrams/${data.id}/image`, {
    headers,
  });
  expect(image.headers()["content-type"]).toBe("image/png");

  await expect(async () => {
    await page.goto("/dashboard");
    const card = page.getByRole("link", { name: title }).locator("img[src^='data:image/png']");
    await expect(card).toBeVisible({ timeout: 2_000 });
  }).toPass();
});
