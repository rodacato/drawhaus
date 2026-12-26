import { test, expect } from "../../fixtures/test";
import { createDiagram, rectangle } from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";

test("the library of a person is there after a reload and in another browser, and only for them", async ({
  createUser,
  openAs,
}) => {
  const user = await createUser("collector");
  const other = await createUser("other");
  const { id } = await createDiagram(user.api, {
    title: "Shapes",
    elements: [rectangle("server", 500, 250, 160, 100)],
  });
  const board = new BoardPage(await openAs(user.storageState));
  const saved = (page = board.page) =>
    page.locator(".library-unit__active:not(:has(.library-unit__adder))");
  const openLibrary = (page = board.page) => page.locator(".sidebar-trigger").first().click();
  await board.open(id);
  await board.waitForEditorRole();

  const edge = await board.canvasPoint(500, 300);
  await board.page.mouse.click(edge.x, edge.y, { button: "right" });
  await board.page.getByText("Add to library").click();
  await openLibrary();
  await expect(saved()).toHaveCount(1);

  await board.page.reload();
  await board.waitForCanvas();
  await openLibrary();
  await expect(saved()).toHaveCount(1);

  const elsewhere = new BoardPage(await openAs(user.storageState));
  await elsewhere.open(id);
  await openLibrary(elsewhere.page);
  await expect(saved(elsewhere.page)).toHaveCount(1);

  const theirs = (await (await other.api.get("/api/library")).json()) as { items: unknown[] };
  expect(theirs.items).toEqual([]);
});

test("a public library can be added from its site", async ({ createUser, openAs }) => {
  const user = await createUser("browser");
  const { id } = await createDiagram(user.api, { title: "Shapes" });
  const page = await openAs(user.storageState);
  const url = "https://libraries.excalidraw.com/libraries/test.excalidrawlib";
  await page.route(url, (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        type: "excalidrawlib",
        version: 2,
        libraryItems: [
          { id: "db", status: "published", created: 1, elements: [rectangle("db", 0, 0, 50, 50)] },
        ],
      },
    }),
  );
  page.on("dialog", (dialog) => dialog.accept());

  await page.goto(`/board/${id}#addLibrary=${encodeURIComponent(url)}`);

  await expect
    .poll(async () => {
      const { items } = (await (await user.api.get("/api/library")).json()) as {
        items: { id: string }[];
      };
      return items.map((item) => item.id);
    })
    .toEqual(["db"]);
});
