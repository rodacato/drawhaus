import { expandLabels, partOf } from "@drawhaus/helpers";
import { DiagramCodeError } from "./convert.js";
import { FONT_SIZE, MAX_LINE, widthOf, wrap } from "./edit/size.js";
import type { El } from "./edit/geometry.js";

/** What a box can say under its label. It holds one of the two. */
export interface PartInput {
  detail?: string;
  code?: string;
}

export type Part = { kind: "detail" | "code"; text: string };

const PART_FONT_SIZE = 16;
const EXCALIFONT = 5;
const COMIC_SHANNS = 8;
/** Every letter of Comic Shanns is this wide, for each pixel of its size. */
const CODE_ADVANCE = 0.55;
const LINE_HEIGHT = 1.25;
const MUTED = "#495057";
const TOP = 5;
const GAP = 8;
const SIDES = 36;
const BOTTOM = 14;

export function partFrom({ detail, code }: PartInput, id: string): Part | undefined {
  if (detail && code) {
    throw new DiagramCodeError(`"${id}" has a detail and a code. Send one of them.`);
  }
  if (detail) return { kind: "detail", text: detail };
  if (code) return { kind: "code", text: code.replace(/\r/g, "").replace(/\t/g, "  ") };
  return undefined;
}

export function sizeWithPart(label: string, part: Part): { width: number; height: number } {
  const lines = wrapped(label, FONT_SIZE);
  const under = layOut(part);
  return {
    width: Math.max(widthOf(lines.join("\n"), FONT_SIZE), under.width) + SIDES,
    height: TOP + lines.length * FONT_SIZE * LINE_HEIGHT + GAP + under.height + BOTTOM,
  };
}

/** The box, its label at the top and the part under it. They are one group, so they move together. */
export function drawWithPart(shape: El, label: El, part: Part, labelId: string, partId: string) {
  const own = Array.isArray(shape.groupIds) ? shape.groupIds : [];
  const groupIds = own.length > 0 ? own : [String(shape.id)];
  const [box, title] = expandLabels(
    [{ ...shape, groupIds, label: { ...label, verticalAlign: "top" } }],
    () => labelId,
  ) as [El, El];

  const { text, width, height } = layOut(part);
  const [x, y] = [Number(box.x), Number(box.y)];
  const top = Number(title.y) + Number(title.height);
  const bottom = y + Number(box.height);
  const under: El = {
    type: "text",
    id: partId,
    x: x + (Number(box.width) - width) / 2,
    y: Math.max(top + (bottom - top - height) / 2, top),
    width,
    height,
    angle: 0,
    text,
    originalText: text,
    fontSize: PART_FONT_SIZE,
    fontFamily: part.kind === "code" ? COMIC_SHANNS : EXCALIFONT,
    lineHeight: LINE_HEIGHT,
    textAlign: part.kind === "code" ? "left" : "center",
    verticalAlign: "top",
    autoResize: true,
    strokeColor: MUTED,
    opacity: shape.opacity ?? 100,
    groupIds,
    frameId: shape.frameId ?? null,
    containerId: null,
    customData: { part: part.kind },
  };
  return { box, title, under };
}

export function readPart(el: El): Part | undefined {
  const kind = partOf(el);
  return kind && { kind, text: String(el.originalText ?? el.text ?? "") };
}

function layOut({ kind, text }: Part) {
  const lines = kind === "code" ? text.split("\n") : wrapped(text, PART_FONT_SIZE);
  const written = lines.join("\n");
  const width =
    kind === "code"
      ? Math.max(...lines.map((line) => [...line].length)) * PART_FONT_SIZE * CODE_ADVANCE
      : widthOf(written, PART_FONT_SIZE);
  return { text: written, width, height: lines.length * PART_FONT_SIZE * LINE_HEIGHT };
}

function wrapped(text: string, fontSize: number): string[] {
  return text.split("\n").flatMap((line) => wrap(line, MAX_LINE, fontSize));
}
