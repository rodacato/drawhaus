import { expandLabels, partOf } from "@drawhaus/helpers";
import { DiagramCodeError } from "./convert.js";
import { FONT_SIZE, MAX_LINE, widthOf, wrap } from "./edit/size.js";
import type { El, Point } from "./edit/geometry.js";

/** What a box can say under its label. It holds one of the two. */
export interface PartInput {
  detail?: string;
  code?: string;
}

export type Part = { kind: "detail" | "code"; text: string };

/** How the texts of a box are written. A person can have changed any of it. */
export interface Look {
  labelSize?: number;
  partSize?: number;
  /** Where a line of the label or of the detail breaks. */
  maxLine?: number;
  /** The space at both sides of the texts, together. */
  sides?: number;
}

const PART_FONT_SIZE = 16;
const EXCALIFONT = 5;
const COMIC_SHANNS = 8;
/** Every letter of Comic Shanns is this wide, for each pixel of its size. */
const CODE_ADVANCE = 0.55;
/** Comic Shanns has none of these, and the font that draws them instead makes them wider. */
const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|[\u{20000}-\u{3ffff}]|\p{Emoji_Presentation}/u;
const WIDE_ADVANCE = 1.3;
const LINE_HEIGHT = 1.25;
const MUTED = "#495057";
const TOP = 5;
const GAP = 8;
const SIDES = 36;
const BOTTOM = 14;
const TEXT_INSET = 5;

export function partFrom({ detail, code }: PartInput, id: string): Part | undefined {
  if (detail && code) {
    throw new DiagramCodeError(`"${id}" has a detail and a code. Send one of them.`);
  }
  if (detail) return { kind: "detail", text: detail };
  if (code) return { kind: "code", text: code.replace(/\r/g, "").replace(/\t/g, "  ") };
  return undefined;
}

export function sizeWithPart(
  label: string,
  part: Part,
  look: Look = {},
): { width: number; height: number } {
  const { labelSize = FONT_SIZE, maxLine = MAX_LINE, sides = SIDES } = look;
  const lines = label.split("\n").flatMap((line) => wrap(line, maxLine, labelSize));
  const under = layOut(part, look);
  return {
    width: Math.max(widthOf(lines.join("\n"), labelSize), under.width) + sides,
    height: TOP + lines.length * labelSize * LINE_HEIGHT + GAP + under.height + BOTTOM,
  };
}

/** The box, its label at the top and the part under it. They are one group, so they move together. */
export function drawWithPart(
  shape: El,
  label: El,
  part: Part,
  ids: { label: string; part: string },
  look: Look = {},
) {
  const own = Array.isArray(shape.groupIds) ? shape.groupIds : [];
  const groupIds = own.length > 0 ? own : [String(shape.id)];
  const fontSize = look.labelSize ?? FONT_SIZE;
  const [box, title] = expandLabels(
    [{ ...shape, groupIds, label: { ...label, fontSize, verticalAlign: "top" } }],
    () => ids.label,
  ) as [El, El];

  const { text, width, height } = layOut(part, look);
  // What is saved is the text as it was sent. With a fixed width, the board breaks it again by itself.
  const isWrapped = text !== part.text;
  const room = isWrapped ? Number(box.width) - TEXT_INSET * 2 : width;
  const [x, y] = [Number(box.x), Number(box.y)];
  const top = Number(title.y) + Number(title.height);
  const bottom = y + Number(box.height);
  const under: El = {
    type: "text",
    id: ids.part,
    x: x + (Number(box.width) - room) / 2,
    y: Math.max(top + (bottom - top - height) / 2, top),
    width: room,
    height,
    angle: box.angle ?? 0,
    text,
    originalText: part.text,
    fontSize: look.partSize ?? PART_FONT_SIZE,
    fontFamily: part.kind === "code" ? COMIC_SHANNS : EXCALIFONT,
    lineHeight: LINE_HEIGHT,
    textAlign: part.kind === "code" ? "left" : "center",
    verticalAlign: "top",
    autoResize: !isWrapped,
    strokeColor: MUTED,
    opacity: shape.opacity ?? 100,
    groupIds,
    frameId: shape.frameId ?? null,
    containerId: null,
    customData: { part: part.kind },
  };
  return { box, title: turnedWith(box, title), under: turnedWith(box, under) };
}

export function readPart(el: El): Part | undefined {
  const kind = partOf(el);
  return kind && { kind, text: String(el.originalText ?? el.text ?? "") };
}

/** Each element turns around its own center, so in a turned box the texts also change place. */
function turnedWith(box: El, text: El): El {
  const angle = Number(box.angle ?? 0);
  if (!angle) return text;
  const middle = (el: El): Point => [
    Number(el.x) + Number(el.width) / 2,
    Number(el.y) + Number(el.height) / 2,
  ];
  const [[cx, cy], [tx, ty]] = [middle(box), middle(text)];
  const [dx, dy] = [tx - cx, ty - cy];
  return {
    ...text,
    x: cx + dx * Math.cos(angle) - dy * Math.sin(angle) - Number(text.width) / 2,
    y: cy + dx * Math.sin(angle) + dy * Math.cos(angle) - Number(text.height) / 2,
  };
}

function layOut({ kind, text }: Part, { partSize = PART_FONT_SIZE, maxLine = MAX_LINE }: Look) {
  const lines =
    kind === "code"
      ? text.split("\n")
      : breakWords(text, maxLine, partSize)
          .split("\n")
          .flatMap((line) => wrap(line, maxLine, partSize));
  const written = lines.join("\n");
  const width =
    kind === "code" ? Math.max(...lines.map(advanceOf)) * partSize : widthOf(written, partSize);
  return { text: written, width, height: lines.length * partSize * LINE_HEIGHT };
}

function advanceOf(line: string): number {
  let advance = 0;
  for (const char of line) advance += WIDE.test(char) ? WIDE_ADVANCE : CODE_ADVANCE;
  return advance;
}

/** Breaks a path or a long name after one of its separators, or anywhere when it has none. */
export function breakWords(text: string, maxLine: number, fontSize: number): string {
  return text.replace(/[^ \n]+/g, (word) => {
    const pieces: string[] = [];
    let rest = word;
    while (widthOf(rest, fontSize) > maxLine) {
      const chars = [...rest];
      let fit = 1;
      while (fit < chars.length && widthOf(chars.slice(0, fit + 1).join(""), fontSize) <= maxLine)
        fit++;
      const start = chars.slice(0, fit).join("");
      const piece = /^.*[/\\._:-](?=.)/su.exec(start)?.[0] ?? start;
      pieces.push(piece);
      rest = rest.slice(piece.length);
    }
    return [...pieces, rest].join("\n");
  });
}
