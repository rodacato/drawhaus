import { randomUUID } from "node:crypto";
import { test, expect } from "../../fixtures/test";
import { createDiagram, rectangle } from "../../fixtures/api";

async function searchTitles(request: import("@playwright/test").APIRequestContext, q: string) {
  const res = await request.get(`/api/diagrams/search?q=${encodeURIComponent(q)}`);
  expect(res.ok()).toBeTruthy();
  const { diagrams } = (await res.json()) as { diagrams: { title: string }[] };
  return diagrams.map((d) => d.title);
}

test.describe("Search Diagrams", () => {
  test("search returns matching diagrams", async ({ request }) => {
    const title = `SearchTest_${randomUUID().slice(0, 8)}`;
    await createDiagram(request, { title });

    expect(await searchTitles(request, title)).toContain(title);
  });

  test("search with no results returns empty", async ({ request }) => {
    expect(await searchTitles(request, "zzz_nonexistent_xyz_99999")).toHaveLength(0);
  });

  test("a board is found by what somebody wrote on it", async ({ page, request, createUser }) => {
    const label = { type: "text", text: "Conciliación\nbancaria", fontSize: 20, fontFamily: 5 };
    const { id } = await createDiagram(request, {
      title: "Untitled",
      elements: [
        {
          ...rectangle("label", 300, 200, 160, 50),
          ...label,
          originalText: "Conciliación bancaria",
        },
      ],
    });

    await page.goto("/dashboard");
    await page.getByRole("searchbox").fill("conciliacion BANCARIA");
    await page.getByRole("searchbox").press("Enter");
    await expect(page.getByText("1 result", { exact: true })).toBeVisible();

    const stranger = await createUser("stranger");
    const titles = await searchTitles(stranger.api, "conciliacion bancaria");
    expect(titles).toEqual([]);

    await request.delete(`/api/diagrams/${id}`);
    expect(await searchTitles(request, "conciliacion bancaria")).toEqual([]);
  });

  test("searching from the dashboard puts the query in the URL", async ({ page }) => {
    await page.goto("/dashboard");

    const searchInput = page.getByPlaceholder("Search titles and the text on your boards...");
    await searchInput.fill("TestSearch");
    await searchInput.press("Enter");

    await expect(page).toHaveURL(/[?&]q=TestSearch/);
  });
});
