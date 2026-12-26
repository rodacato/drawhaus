import { test, expect } from "../../fixtures/test";
import { personalWorkspaceId } from "../../fixtures/api";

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
  const drawn = await request.post("http://localhost:4000/v1/draw", {
    headers,
    data: { title, mermaid: "flowchart LR\n web --> api" },
  });
  const { data } = (await drawn.json()) as { data: { id: string } };

  const image = await request.get(`http://localhost:4000/v1/diagrams/${data.id}/image`, {
    headers,
  });
  expect(image.headers()["content-type"]).toBe("image/png");

  await expect(async () => {
    await page.goto("/dashboard");
    const card = page.locator("img[src^='data:image/png']").and(page.getByAltText(title));
    await expect(card).toBeVisible({ timeout: 2_000 });
  }).toPass();
});
