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
    customData: { note: shape.id },
    label: { text: breakWords(text, NOTE_LINE, NOTE_FONT_SIZE), fontSize: NOTE_FONT_SIZE },
  };
  return expandLabels([note], () => labelId) as El[];
}

/**
 * The ids of the notes that an agent tied to a shape, and of the notes about those. The notes of a
 * person stay out, also a copy of one of an agent: it has another id, and keeps the mark of the first.
 */
export function notesAbout(elements: readonly El[], shapeId: string): string[] {
  const notes = new Set(
    elements.filter((el) => el.type === "stickynote" && noteMark(el) === el.id).map((el) => el.id),
  );
  const found = new Set<unknown>([shapeId]);
  // A set also goes through what is added to it on the way.
  for (const about of found) {
    for (const el of elements) {
      const [from, to] = el.type === "arrow" ? endsOf(el) : [];
      if (to === about && notes.has(from)) found.add(from);
    }
  }
  found.delete(shapeId);
  return [...found].map(String);
}

function noteMark(el: El): unknown {
  return (el.customData as El | null | undefined)?.note;
}

function linesOf(text: string): string[] {
  return breakWords(text, NOTE_LINE, NOTE_FONT_SIZE)
    .split("\n")
    .flatMap((line) => wrap(line, NOTE_LINE, NOTE_FONT_SIZE));
}
