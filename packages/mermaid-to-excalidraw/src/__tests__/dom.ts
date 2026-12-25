import { JSDOM } from "jsdom";

// Upstream reads the SVG that it renders, so it needs a DOM. Import this before "../index.js".
const { window } = new JSDOM("");
Object.assign(globalThis, { document: window.document, DOMParser: window.DOMParser });
