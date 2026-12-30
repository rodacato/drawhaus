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
const TIE_STYLE = {
  strokeStyle: "dashed",
  strokeWidth: 1,
  startArrowhead: null,
  endArrowhead: null,
};

/** What turns an arrow from a note to its shape into its line. */
export const tieOf = (noteId: string): El => ({ ...TIE_STYLE, customData: { tie: noteId } });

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
  const [drawn, written] = expandLabels([note], () => labelId) as [El, El];
  // The breaks in a long word are only for the eye: who copies an address needs it whole.
  return [drawn, { ...written, originalText: text }];
}

/** Whether an arrow was drawn as the line of a note, also a copy of one. */
export const looksLikeTie = (el: El) => el.type === "arrow" && markOf(el, "tie") !== undefined;

/** Whether an arrow is the line of a note, and not one that somebody drew from it. */
export function isTie(el: El): boolean {
  const [note] = endsOf(el);
  return el.type === "arrow" && note !== undefined && markOf(el, "tie") === note;
}

/**
 * The ids of the notes that an agent tied to these shapes, and of the notes about those. The notes of
 * a person stay out, also a copy of one of an agent: it has another id, and the mark of the first.
 */
export function notesAbout(elements: readonly El[], shapeIds: readonly string[]): string[] {
  const notes = new Set(
    elements
      .filter((el) => el.type === "stickynote" && markOf(el, "note") === el.id)
      .map((el) => el.id),
  );
  const tied = new Map<unknown, string[]>();
  for (const el of elements) {
    const [note, about] = isTie(el) ? endsOf(el) : [];
    if (!notes.has(note)) continue;
    const others = tied.get(about);
    if (others) others.push(String(note));
    else tied.set(about, [String(note)]);
  }
  // A set also goes through what is added to it on the way.
  const found = new Set(shapeIds);
  for (const id of found) for (const note of tied.get(id) ?? []) found.add(note);
  return [...found].slice(new Set(shapeIds).size);
}

function markOf(el: El, mark: "note" | "tie"): unknown {
  return (el.customData as El | null | undefined)?.[mark];
}

function linesOf(text: string): string[] {
  return breakWords(text, NOTE_LINE, NOTE_FONT_SIZE)
    .split("\n")
    .flatMap((line) => wrap(line, NOTE_LINE, NOTE_FONT_SIZE));
}
