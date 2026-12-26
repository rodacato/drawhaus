import { test, expect } from "../../fixtures/test";
import { createShareLink, rectangle } from "../../fixtures/api";
import { sharedBoard } from "../../support/team";

test("a deleted board closes for everyone, and comes back whole from the trash", async ({
  createUser,
  openAs,
  anonApi,
}) => {
  const { owner, teammate, diagram, ownerBoard, teammateBoard } = await sharedBoard(
    { createUser, openAs },
    { title: "Going away", elements: [rectangle("kept", 500, 250, 160, 100)] },
  );
  const token = await createShareLink(owner.api, diagram.id, "editor");
  await owner.api.post(`/api/diagrams/${diagram.id}/comments`, {
    data: { elementId: "kept", body: "Remember me" },
  });
  await teammateBoard.open(diagram.id);
  await teammateBoard.waitForEditorRole();

  const { page } = ownerBoard;
  await page.goto("/dashboard");
  await page.getByText("Going away").first().hover();
  await page.getByTitle("More actions").first().click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Move to trash" }).click();
  await expect(page.getByText("Diagram moved to the trash")).toBeVisible();

  await expect(teammateBoard.page.getByText(/This board was deleted/)).toBeVisible();
  for (const api of [owner.api, teammate.api]) {
    expect((await api.get(`/api/diagrams/${diagram.id}`)).status()).toBe(404);
    const { diagrams } = (await (await api.get("/api/diagrams")).json()) as { diagrams: unknown[] };
    expect(diagrams).toEqual([]);
  }
  expect((await anonApi.get(`/api/share/link/${token}`)).status()).toBe(404);
  expect((await teammate.api.post(`/api/trash/${diagram.id}/restore`)).status()).toBe(403);

  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page.getByText("Deleted for good in 30 days")).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("The trash is empty.")).toBeVisible();

  await ownerBoard.open(diagram.id);
  await expect.poll(() => ownerBoard.elementIds()).toEqual(["kept"]);
  expect((await anonApi.get(`/api/share/link/${token}`)).ok()).toBe(true);
  const { threads } = (await (
    await owner.api.get(`/api/diagrams/${diagram.id}/comments`)
  ).json()) as { threads: { body: string }[] };
  expect(threads.map((thread) => thread.body)).toEqual(["Remember me"]);
});

test("a board can be deleted for good, only from the trash", async ({ createUser, openAs }) => {
  const { owner, diagram, ownerBoard } = await sharedBoard(
    { createUser, openAs },
    { title: "Old idea" },
  );
  expect((await owner.api.delete(`/api/trash/${diagram.id}`)).status()).toBe(404);
  await owner.api.delete(`/api/diagrams/${diagram.id}`);

  const { page } = ownerBoard;
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete for good" }).click();

  await expect(page.getByText("The trash is empty.")).toBeVisible();
  expect((await owner.api.post(`/api/trash/${diagram.id}/restore`)).status()).toBe(404);
});
