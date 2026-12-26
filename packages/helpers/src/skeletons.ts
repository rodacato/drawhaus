import { expandLabels, measure } from "./labels.js";

type RawElement = Record<string, unknown>;

const DEFAULT_FONT_SIZE = 20;
const EXCALIFONT = 5;
const LINE_HEIGHT = 1.25;
const PADDING = 5;
const DEFAULT_SIZE = 100;

/**
 * Turns the skeletons of a diagram converter into elements that can be saved, without the editor,
 * which needs a browser. The board fills in the rest of each element when it loads the scene.
 *
 * The same diagram always gets the same ids, so a comment stays on its element after a redraw.
 */
export function skeletonsToElements(skeletons: readonly object[]): unknown[] {
  const named = nameAll(skeletons as RawElement[]);
  const elements = named.map((el) => {
    if (el.type === "text") return asText(el);
    if (el.type === "arrow" || el.type === "line") return asLinear(el);
    return asShape(el);
  });
  return expandLabels(bindArrows(elements), (containerId) => `${containerId}:label`);
}

/** Elements without an id are named after their text, because their order changes in an edit. */
function nameAll(skeletons: RawElement[]): RawElement[] {
  const taken = new Set<string>();
  return skeletons.map((el) => {
    const label = (el.label as RawElement | undefined)?.text ?? el.text;
    const wanted = typeof el.id === "string" && el.id ? el.id : [el.type, label].join(":");
    const base = wanted.replace(/:$/, "");
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}~${n}`;
    taken.add(id);
    return { ...el, id };
  });
}

function asText(el: RawElement): RawElement {
  const text = String(el.text ?? "");
  const fontSize = (el.fontSize as number | undefined) ?? DEFAULT_FONT_SIZE;
  const { width, height } = sizeOf(text, fontSize);
  // The converter gives the point that the text is aligned to, not its corner.
  const dx = el.textAlign === "center" ? width / 2 : el.textAlign === "right" ? width : 0;
  const dy =
    el.verticalAlign === "middle" ? height / 2 : el.verticalAlign === "bottom" ? height : 0;
  return {
    ...el,
    x: number(el.x) - dx,
    y: number(el.y) - dy,
    width,
    height,
    text,
    originalText: text,
    fontSize,
    fontFamily: EXCALIFONT,
    lineHeight: LINE_HEIGHT,
    autoResize: true,
  };
}

function asLinear(el: RawElement): RawElement {
  const points = (el.points as [number, number][] | undefined) ?? [
    [0, 0],
    [number(el.width), number(el.height)],
  ];
  const [width, height] = [0, 1].map((axis) => {
    const values = points.map((point) => point[axis]);
    return Math.max(...values) - Math.min(...values);
  });
  return { ...el, x: number(el.x), y: number(el.y), points, width, height };
}

function asShape(el: RawElement): RawElement {
  const label = el.label as RawElement | undefined;
  const text = label?.text ? String(label.text) : undefined;
  const fit = text
    ? sizeOf(text, (label?.fontSize as number | undefined) ?? DEFAULT_FONT_SIZE)
    : undefined;
  return {
    ...el,
    x: number(el.x),
    y: number(el.y),
    width: el.width || (fit ? fit.width + PADDING * 2 : DEFAULT_SIZE),
    height: el.height || (fit ? fit.height + PADDING * 2 : DEFAULT_SIZE),
  };
}

/** The board reads the binding on both sides: the arrow names its shapes, and each shape its arrows. */
function bindArrows(elements: RawElement[]): RawElement[] {
  const shapes = new Set(elements.filter((el) => el.type !== "arrow").map((el) => el.id));
  const arrowsOf = new Map<unknown, RawElement[]>();

  const bound = elements.map(({ start, end, ...el }) => {
    if (el.type !== "arrow") return el;
    const bindingTo = (target: unknown) => {
      const id = (target as RawElement | undefined)?.id;
      if (!shapes.has(id)) return null;
      const refs = arrowsOf.get(id) ?? [];
      if (!refs.some((ref) => ref.id === el.id)) refs.push({ type: "arrow", id: el.id });
      arrowsOf.set(id, refs);
      return { elementId: id, focus: 0, gap: 1 };
    };
    return { ...el, startBinding: bindingTo(start), endBinding: bindingTo(end) };
  });
  return bound.map((el) =>
    arrowsOf.has(el.id) ? { ...el, boundElements: arrowsOf.get(el.id) } : el,
  );
}

function sizeOf(text: string, fontSize: number): { width: number; height: number } {
  const lines = text.split("\n");
  return {
    width: Math.max(...lines.map((line) => measure(line, fontSize))),
    height: lines.length * fontSize * LINE_HEIGHT,
  };
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
