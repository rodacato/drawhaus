/**
 * Captures for the project site and the landing page of the app, at 1440×900.
 *
 * Everything on them is real: the people are signed in, their cursors come through the socket, and
 * the board of the agent is drawn and answered over MCP. Only the content is made up.
 *
 * Usage (from e2e/):
 *   npm run screenshots
 */

import path from "path";
import type { APIRequestContext, Page } from "@playwright/test";
import heroElements from "../../fixtures/demo-elements.json";
import demoDiagrams from "../../fixtures/demo-diagrams.json";
import {
  ADMIN_USER,
  expect,
  loginApi,
  newApiContext,
  test,
  type TestUser,
} from "../../fixtures/test";
import {
  addWorkspaceMember,
  createDiagram,
  createFolder,
  createWorkspace,
} from "../../fixtures/api";
import { BoardPage } from "../../pages/board.page";
import { API_URL } from "../../support/ports";
import { liveSceneIds } from "../../support/scene";

const VIEWPORT = { width: 1440, height: 900 };
const OUTPUT_DIR = path.resolve(__dirname, "../../../apps/frontend/public/screenshots");

const MERMAID = `flowchart TD
  request[User request] --> auth{Signed in?}
  auth -->|yes| api[API]
  auth -->|no| login[Login page]
  api --> service[Order service]
  service --> db[(Database)]
  service --> cache[Cache]`;

const PLANTUML = `@startuml
class Order {
  -id: string
  -status: Status
  +pay(): void
}
class Customer {
  -name: string
  +orders(): Order[]
}
class Payment {
  -amount: number
  +refund(): void
}
enum Status {
  PENDING
  PAID
}
Customer --> Order : places
Order --> Payment : paid by
Order --> Status
@enduml`;

async function register(name: string): Promise<TestUser> {
  const api = await newApiContext();
  const user = {
    name,
    email: `${name.split(" ")[0].toLowerCase()}@drawhaus.test`,
    password: "Demo1234!pass",
  };
  const res = await api.post("/api/auth/register", { data: user });
  expect(res.status(), await res.text()).toBe(201);
  const { user: created } = (await res.json()) as { user: { id: string } };
  return { ...user, id: created.id, api, storageState: await api.storageState() };
}

/** Calls the tools of the MCP endpoint, as an agent does. */
async function agentOf(api: APIRequestContext, workspaceId: string) {
  const key = await api.post("/api/api-keys", { data: { name: "Coding agent", workspaceId } });
  const { plainKey } = (await key.json()) as { plainKey: string };
  return async (name: string, args: object): Promise<string> => {
    const res = await api.post(`${API_URL}/mcp`, {
      headers: {
        Authorization: `Bearer ${plainKey}`,
        Accept: "application/json, text/event-stream",
      },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    });
    const { result } = (await res.json()) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(result.isError, result.content[0].text).toBeFalsy();
    return result.content[0].text;
  };
}

async function capture(page: Page, name: string) {
  await page.addStyleTag({
    content: `*, *::before, *::after { transition: none !important; caret-color: transparent !important; }
      .HintViewer { display: none !important; }`,
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUTPUT_DIR, `${name}.png`) });
}

test.describe("Marketing screenshots", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });
  test.use({ viewport: VIEWPORT });

  let maya: TestUser;
  let rafa: TestUser;
  let workspaceId: string;
  let architectureId: string;
  let checkoutId: string;

  test.beforeAll(async () => {
    maya = await register("Maya Cruz");
    rafa = await register("Rafa Aguilar");
    workspaceId = (await createWorkspace(maya.api, "Storefront")).id;
    await addWorkspaceMember(maya.api, workspaceId, rafa, "editor");
    for (const name of ["Backend", "Product"]) await createFolder(maya.api, workspaceId, name);

    const board = { workspaceId, appState: {} };
    for (const { title, elements } of demoDiagrams.diagrams) {
      await createDiagram(maya.api, { ...board, title: title.split(" — ")[0], elements });
    }
    // The title of the board already says it.
    const elements = heroElements.elements.filter(({ id }) => id !== "title");
    architectureId = (
      await createDiagram(maya.api, { ...board, title: "System architecture", elements })
    ).id;

    const agent = await agentOf(maya.api, workspaceId);
    const drawn = await agent("draw", {
      title: "What happens after you press Pay",
      nodes: [
        { id: "web", label: "Checkout page", kind: "frontend" },
        { id: "api", label: "Orders API", kind: "backend" },
        { id: "db", label: "Orders", kind: "database" },
        { id: "queue", label: "Payment queue", kind: "queue" },
        { id: "worker", label: "Payment worker", kind: "backend" },
        { id: "bank", label: "Card processor", kind: "external" },
      ],
      edges: [
        { from: "web", to: "api", label: "sends the order" },
        { from: "api", to: "db", label: "saves it as pending" },
        { from: "api", to: "queue", label: "asks for the payment" },
        { from: "queue", to: "worker", label: "one at a time" },
        { from: "worker", to: "bank", label: "charges the card" },
      ],
    });
    checkoutId = /id: (\S+)/.exec(drawn)![1];

    const comment = async (elementId: string, body: string) => {
      const res = await maya.api.post(`/api/diagrams/${checkoutId}/comments`, {
        data: { elementId, body },
      });
      expect(res.ok(), await res.text()).toBeTruthy();
    };
    await comment("bank", "What does the customer see if the card is declined?");
    const seen = await agent("view", { diagramId: checkoutId });
    const threadId = /- thread (\S+),/.exec(seen)![1];
    await agent("edit", {
      diagramId: checkoutId,
      nodes: [{ id: "mail", label: "Email to the customer", kind: "external" }],
      edges: [{ from: "worker", to: "mail", label: "tells the result" }],
    });
    await agent("reply", {
      diagramId: checkoutId,
      threadId,
      message:
        "The page only says that the order is pending. The worker sends an email with the result, so I added it to the board.",
    });
  });

  test.afterAll(async () => {
    await maya.api.dispose();
    await rafa.api.dispose();
  });

  // Boards that a person made get their thumbnail when somebody opens them.
  test("thumbnails", async ({ openAs }) => {
    const page = await openAs(maya.storageState);
    const res = await maya.api.get(`/api/diagrams?workspaceId=${workspaceId}`);
    const { diagrams } = (await res.json()) as { diagrams: { id: string }[] };
    const board = new BoardPage(page);
    for (const { id } of diagrams) {
      await board.open(id);
      await board.waitForEditorRole();
      await expect.poll(() => liveSceneIds(page).then((ids) => ids.length)).toBeGreaterThan(0);
      const spot = await board.canvasPoint(700, 700);
      await page.mouse.click(spot.x, spot.y);
      await page.waitForTimeout(2_500);
    }
  });

  test("agent", async ({ openAs }) => {
    const page = await openAs(maya.storageState);
    await page.setViewportSize(VIEWPORT);
    const board = new BoardPage(page);
    await page.goto(`/board/${checkoutId}`);
    await board.waitForEditorRole();
    await page.getByRole("button", { name: "Comments" }).first().click();
    await expect(page.getByText("so I added it to the board")).toBeVisible();
    await capture(page, "screenshot-agent");
  });

  test("people", async ({ openAs }) => {
    const page = await openAs(maya.storageState);
    const other = await openAs(rafa.storageState);
    const [board, otherBoard] = [new BoardPage(page), new BoardPage(other)];
    for (const each of [board, otherBoard]) {
      await each.page.setViewportSize(VIEWPORT);
      await each.open(architectureId);
      await each.waitForEditorRole();
    }
    const box = otherBoard.page.locator("canvas.excalidraw__canvas.interactive");
    await expect(box).toBeVisible();

    const point = async () => {
      const from = await otherBoard.canvasPoint(520, 690);
      await other.mouse.move(from.x - 60, from.y);
      await other.mouse.move(from.x, from.y, { steps: 6 });
    };
    await expect.poll(() => liveSceneIds(page).then((ids) => ids.length)).toBeGreaterThan(0);
    await point();
    await page.waitForTimeout(1_000);
    await capture(page, "hero-editor");

    await page.getByRole("button", { name: "Share & Collaborate" }).click();
    await page.waitForTimeout(800);
    // The panel takes a part of the canvas, so the drawing goes back to the middle.
    const middle = await board.canvasPoint(500, 760);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(150, 0);
    await point();
    await capture(page, "screenshot-collab");
  });

  for (const [name, code, title] of [
    ["mermaid", MERMAID, "Order request"],
    ["plantuml", PLANTUML, "Order model"],
  ]) {
    test(`import from ${name}`, async ({ openAs }) => {
      const page = await openAs(maya.storageState);
      await page.setViewportSize(VIEWPORT);
      const { id } = await createDiagram(maya.api, { title, workspaceId });
      const board = new BoardPage(page);
      await board.open(id);
      await board.waitForEditorRole();
      await page.getByRole("button", { name: "Import from Code" }).click();
      await page.getByLabel("Diagram code").fill(code);
      await page.waitForTimeout(1_000);
      await page.getByRole("button", { name: "Add to Canvas" }).click();
      await expect.poll(() => liveSceneIds(page).then((ids) => ids.length)).toBeGreaterThan(5);
      await board.waitUntilSaved();

      const empty = await board.canvasPoint(1000, 780);
      await page.mouse.click(empty.x, empty.y);
      await page.keyboard.press("Shift+Digit1");
      await page.waitForTimeout(1_000);

      // The panel closes after an import. This shows the code beside what came out of it.
      await page.getByRole("button", { name: "Import from Code" }).click();
      await page.getByLabel("Diagram code").fill(code);
      await page.waitForTimeout(1_000);
      await capture(page, `screenshot-code-import-${name}`);
    });
  }

  test("dashboard", async ({ openAs }) => {
    const page = await openAs(maya.storageState);
    await page.setViewportSize(VIEWPORT);
    await page.goto("/dashboard");
    await expect(page.getByText("What happens after you press Pay")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await capture(page, "screenshot-dashboard");
  });

  test("admin", async ({ openAs }) => {
    const admin = await loginApi(ADMIN_USER.email, ADMIN_USER.password);
    const page = await openAs(await admin.storageState());
    await admin.dispose();
    await page.setViewportSize(VIEWPORT);
    await page.goto("/settings?tab=admin-overview");
    await expect(page.getByText("Admin Dashboard")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await capture(page, "screenshot-admin");
  });
});
