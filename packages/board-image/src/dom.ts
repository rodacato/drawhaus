import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createCanvas, DOMMatrix, GlobalFonts, Image, ImageData, Path2D } from "@napi-rs/canvas";
import { JSDOM } from "jsdom";

const FONTS = fileURLToPath(new URL("./fonts/", import.meta.url));
/** The folders that are not named as the font of the editor. */
const FAMILIES: Record<string, string> = {
  ComicShanns: "Comic Shanns",
  Liberation: "Liberation Sans",
  Lilita: "Lilita One",
};
/** Chinese, Japanese and Korean. Its 12 MB are only read when a board needs them. */
const LARGE_FONT = "Xiaolai";
const LARGE_FONT_TEXT = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

const FROM_JSDOM = [
  "document",
  "navigator",
  "location",
  "localStorage",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "DOMParser",
  "XMLSerializer",
  "MutationObserver",
  "FileReader",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLCanvasElement",
  "HTMLImageElement",
  "SVGElement",
  "KeyboardEvent",
];

/** The fonts are registered in the canvas, so for the editor they are always there. */
class LoadedFont {
  readonly status = "loaded";
  readonly unicodeRange?: string;

  constructor(
    readonly family: string,
    readonly source: unknown,
    descriptors?: { unicodeRange?: string },
  ) {
    this.unicodeRange = descriptors?.unicodeRange;
  }

  load() {
    return Promise.resolve(this);
  }
}

/** Gives the editor the parts of a browser that its exporter uses. Runs before it is imported. */
export function installDom(): void {
  const { window } = new JSDOM("<!doctype html><body></body>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const { document } = window;
  const createElement = document.createElement.bind(document);
  document.createElement = ((name: string, options?: ElementCreationOptions) =>
    name.toLowerCase() === "canvas"
      ? Object.assign(createCanvas(300, 150), { style: {} })
      : createElement(name, options)) as typeof document.createElement;
  const fonts = {
    add() {},
    has: () => true,
    check: () => true,
    load: async () => [],
    forEach() {},
  };
  Object.defineProperty(document, "fonts", { value: fonts });

  const extra = {
    FontFace: LoadedFont,
    Path2D,
    DOMMatrix,
    Image,
    ImageData,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  };
  const own = Object.fromEntries(FROM_JSDOM.map((name) => [name, window[name] as unknown]));
  define(globalThis, { ...own, ...extra, window });
  define(window, extra);
  for (const folder of fs.readdirSync(FONTS)) if (folder !== LARGE_FONT) registerFont(folder);
  // The editor names Helvetica, which only some systems have.
  registerFont("Liberation", "Helvetica");
}

let hasLargeFont = false;

export function loadFontsFor(elements: readonly unknown[]): void {
  if (hasLargeFont) return;
  const texts = elements.map((el) => {
    const { text, name } = el as { text?: unknown; name?: unknown };
    return `${typeof text === "string" ? text : ""}${typeof name === "string" ? name : ""}`;
  });
  if (!texts.some((text) => LARGE_FONT_TEXT.test(text))) return;
  registerFont(LARGE_FONT);
  hasLargeFont = true;
}

function registerFont(folder: string, family = FAMILIES[folder] ?? folder): void {
  for (const file of fs.readdirSync(`${FONTS}${folder}`)) {
    GlobalFonts.registerFromPath(`${FONTS}${folder}/${file}`, family);
  }
}

function define(target: object, values: object): void {
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(target, name, { value, configurable: true, writable: true });
  }
}
