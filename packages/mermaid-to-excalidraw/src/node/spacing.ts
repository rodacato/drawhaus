import { parseMermaidToExcalidraw } from "../index.js";
import type {
  ExcalidrawElementSkeleton,
  MermaidConfig,
  MermaidToExcalidrawResult,
} from "../types.js";

const DEFAULT_SPACING = 75;
const MARGIN = 40;
const ATTEMPTS = 4;

/**
 * The converter makes a diamond larger after the layout when its text does not fit, and it can end
 * up over its neighbors. This lays the diagram out again with more space until it does not.
 */
export async function parseWithRoom(
  code: string,
  config: MermaidConfig,
): Promise<MermaidToExcalidrawResult> {
  let result = await parseMermaidToExcalidraw(code, config);
  if (result.diagramType !== "flowchart") return result;

  let spacing = DEFAULT_SPACING;
  for (let attempt = 1; attempt < ATTEMPTS; attempt++) {
    const overlap = largestOverlap(result.elements);
    if (overlap === 0) break;
    spacing += Math.ceil(overlap) + MARGIN;
    const init = JSON.stringify({ flowchart: { nodeSpacing: spacing, rankSpacing: spacing } });
    result = await parseMermaidToExcalidraw(`${code}\n%%{init: ${init}}%%`, {
      ...config,
      maxTextSize: Infinity,
    });
  }
  return result;
}

function largestOverlap(elements: ExcalidrawElementSkeleton[]): number {
  const ids = new Set(elements.map((el) => el.id));
  const isGroup = (el: ExcalidrawElementSkeleton) => ids.has(`${el.id}__title`);
  const nodes = elements.filter(
    (el) => ["rectangle", "ellipse", "diamond"].includes(el.type) && !isGroup(el),
  );

  let largest = 0;
  for (const diamond of nodes.filter((el) => el.type === "diamond")) {
    for (const other of nodes) {
      if (other === diamond) continue;
      const depth = Math.min(
        shared(diamond, other, "x", "width"),
        shared(diamond, other, "y", "height"),
      );
      largest = Math.max(largest, depth);
    }
  }
  return largest;
}

function shared(
  a: ExcalidrawElementSkeleton,
  b: ExcalidrawElementSkeleton,
  start: "x" | "y",
  size: "width" | "height",
): number {
  const [a0, b0] = [a[start] ?? 0, b[start] ?? 0];
  return Math.min(a0 + (a[size] ?? 0), b0 + (b[size] ?? 0)) - Math.max(a0, b0);
}
