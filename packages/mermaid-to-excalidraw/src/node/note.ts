import { expandLabels } from "@drawhaus/helpers";
import { endsOf } from "./edit/board.js";
import { widthOf, wrap } from "./edit/size.js";
import type { El } from "./edit/geometry.js";
import { breakWords } from "./part.js";

/** Something to know about one shape, written on a sticky note beside it. */
export interface Note {
  id: string;
  /** Id of the shape. */
  about: string;
  text: string;
}

const NOTE_FONT_SIZE = 16;
const NOTE_LINE = 200;
const NOTE_COLOR = "#ffec99";
/** The padding of a note at both sides, with some room for what the board measures wider. */
const SIDES = 36;
/** The padding above and under the text, and the date at the bottom. */
const AROUND = 52;

/** The line between a note and its shape. It is an arrow without heads, because a line has no ends. */
export const TIE_STYLE = {
  strokeStyle: "dashed",
  strokeWidth: 1,
  startArrowhead: null,
  endArrowhead: null,
};

export function noteSize(text: string): { width: number; height: number } {
  const lines = linesOf(text);
  return {
    width: Math.max(widthOf(lines.join("\n"), NOTE_FONT_SIZE), 80) + SIDES,
    height: lines.length * NOTE_FONT_SIZE * 1.25 + AROUND,
  };
}

/** The note and its text, in a box of the size that `noteSize` gives. */
export function drawNote(shape: El, text: string, labelId: string): El[] {
  const note = {
    ...shape,
    type: "stickynote",
    baseHeight: shape.height,
    backgroundColor: NOTE_COLOR,
    fillStyle: "solid",
    strokeWidth: 1,
    roundness: null,
    groupIds: [],
    customData: { note: true },
    label: { text: breakWords(text, NOTE_LINE, NOTE_FONT_SIZE), fontSize: NOTE_FONT_SIZE },
  };
  return expandLabels([note], () => labelId) as El[];
}

/** The ids of the notes of an agent that are tied to a shape. The notes of a person stay out. */
export function notesAbout(elements: readonly El[], shapeId: string): string[] {
  const ties = elements.filter(
    (el) => el.type === "arrow" && !el.startArrowhead && !el.endArrowhead,
  );
  const near = new Set(ties.map(endsOf).flatMap((ends) => (ends.includes(shapeId) ? ends : [])));
  return elements
    .filter((el) => el.type === "stickynote" && (el.customData as El | undefined)?.note === true)
    .map((el) => String(el.id))
    .filter((id) => id !== shapeId && near.has(id));
}

function linesOf(text: string): string[] {
  return breakWords(text, NOTE_LINE, NOTE_FONT_SIZE)
    .split("\n")
    .flatMap((line) => wrap(line, NOTE_LINE, NOTE_FONT_SIZE));
}
