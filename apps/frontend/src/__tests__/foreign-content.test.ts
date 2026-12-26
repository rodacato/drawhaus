import { describe, expect, test, vi } from "vitest";
import type { ExcalidrawApi } from "../lib/excalidraw";
import { canEmbed, guarded, hasForeignHtml, withoutForeignHtml } from "../lib/foreign-content";

describe("canEmbed", () => {
  test.each([
    "https://www.youtube.com/watch?v=1",
    "https://figma.com/file/1",
    "https://me.simplepdf.eu/form",
  ])("shows %s", (link) => expect(canEmbed(link)).toBe(true));

  test.each([
    "https://example.com",
    "https://youtube.com.example.com",
    "https://example.com/?u=youtube.com",
    "https://forms.microsoft.com/r/1",
    "https://a.b.simplepdf.eu",
    "javascript:alert(1)//youtube.com",
    "youtube.com",
    "",
    null,
  ])("does not show %s", (link) => expect(canEmbed(link)).toBe(false));
});

const page = { generationData: { status: "done", html: "<h1>Hi</h1>" } };
const clean = { id: "a", type: "iframe", version: 3 };
const dirty = { ...clean, customData: page };

describe("withoutForeignHtml", () => {
  test.each([
    ["the page of an iframe", dirty],
    ["a page in the prototype of its data", `{"customData":{"__proto__":${JSON.stringify(page)}}}`],
    ["a page in its own prototype", `{"__proto__":{"customData":${JSON.stringify(page)}}}`],
  ])("takes away %s", (_, extra) => {
    // `JSON.parse` keeps `__proto__` as an own key, as in a scene that comes from the server.
    const element =
      typeof extra === "string"
        ? JSON.parse(`${JSON.stringify(clean).slice(0, -1)},${extra.slice(1)}`)
        : extra;
    expect(hasForeignHtml([element])).toBe(true);
    const [kept] = withoutForeignHtml([element]);
    expect(kept).toEqual(clean);
    expect(Object.keys(kept as object)).toEqual(["id", "type", "version"]);
    expect(hasForeignHtml([kept])).toBe(false);
  });

  test("leaves the rest as it is, whatever its shape", () => {
    const rest = [
      { id: "b", type: "rectangle", customData: { kind: "db" } },
      { id: "c", type: "rectangle", customData: "x" },
      { id: "d", type: "iframe" },
      null,
      5,
    ];
    expect(withoutForeignHtml(rest)).toEqual(rest);
    expect(hasForeignHtml(rest)).toBe(false);
  });
});

test("a guarded api cleans the scenes that it is given, and keeps the rest", () => {
  const updateScene = vi.fn();
  const getSceneElements = vi.fn(() => ["scene"]);
  const api = guarded({ updateScene, getSceneElements } as unknown as ExcalidrawApi);

  api.updateScene({ elements: [dirty], captureUpdate: "NEVER" } as never);
  api.updateScene({ appState: { scrollX: 1 } } as never);

  expect(updateScene).toHaveBeenNthCalledWith(1, { elements: [clean], captureUpdate: "NEVER" });
  expect(updateScene).toHaveBeenNthCalledWith(2, { appState: { scrollX: 1 } });
  expect(api.getSceneElements()).toEqual(["scene"]);
});
