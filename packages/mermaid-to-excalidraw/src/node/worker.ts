import { parentPort } from "node:worker_threads";
import {
  measureLine,
  MAX_ELEMENTS,
  skeletonsToElements,
  validateElements,
} from "@drawhaus/helpers";
import { JSDOM } from "jsdom";
import type { WorkerReply, WorkerRequest } from "./convert.js";

/** The converter sizes the shapes with a canvas when there is one, so it gets the board's font. */
class TextCanvas {
  getContext() {
    return {
      font: "",
      fillStyle: "",
      measureText(text: string) {
        return { width: measureLine(text, parseFloat(this.font) || 16) };
      },
    };
  }
}

// The converter reads the SVG that it lays out. These globals are why it runs in its own thread.
const { window } = new JSDOM("");
window.HTMLCanvasElement.prototype.getContext = new TextCanvas()
  .getContext as unknown as typeof window.HTMLCanvasElement.prototype.getContext;
Object.assign(globalThis, {
  document: window.document,
  DOMParser: window.DOMParser,
  OffscreenCanvas: TextCanvas,
});

const { parseWithRoom } = await import("./spacing.js");
const { withStableIds } = await import("../stable-ids.js");

parentPort!.on("message", async (request: WorkerRequest) => {
  parentPort!.postMessage(await reply(request));
});

async function reply({ code, maxTextSize }: WorkerRequest): Promise<WorkerReply> {
  try {
    const result = await parseWithRoom(code, { maxTextSize });
    const { elements } = result;
    if (elements.some((el) => el.type === "image")) return { problem: "not-editable" };
    if (elements.length === 0) return { problem: "empty" };
    if (elements.length > MAX_ELEMENTS) return { problem: "too-large" };
    const drawn = skeletonsToElements(withStableIds(result));
    // The rest of the API must accept what this one draws.
    if (!validateElements(drawn).valid) return { problem: "too-large" };
    return { elements: drawn };
  } catch (error) {
    return { problem: "invalid", detail: error instanceof Error ? error.message : String(error) };
  }
}
