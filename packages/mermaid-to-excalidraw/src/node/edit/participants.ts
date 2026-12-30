import { pathOf } from "./resize.js";
import { DiagramCodeError } from "../convert.js";
import { endsOf, isLinear, noRoom, quoteId, type Board } from "./board.js";
import {
  boxOf,
  crosses,
  entryPoint,
  grow,
  num,
  overlaps,
  type Box,
  type El,
  type Point,
} from "./geometry.js";
import { fits, growGroups, segmentsOf } from "./placement.js";
import { FONT_SIZE, MAX_LINE, sizeFor, widthOf, wrap } from "./size.js";
import { setBoundText } from "./text.js";
import type { Participant, ParticipantFigure } from "@drawhaus/helpers";

/** How far a name stays from a message. */
const GAP = 6;
const TOUCH = 3;
const MIN_MESSAGE = 30;
/** Where a name breaks its lines: the narrow ones fit between two other participants. */
const WIDTHS = [MAX_LINE, 180, 140, 100];

/**
 * The id that an edit works with. A participant of a sequence diagram has many parts, and all of
 * them, its id in the Mermaid code and its name lead to the one that `view` shows.
 */
export function resolveId(board: Board, id: string): string {
  const { participants } = board.seen;
  const parts = ({ figures }: Participant) =>
    figures.flatMap(({ partIds, textId }) => [...partIds, textId]);
  if (board.has(id)) return participants.find((one) => parts(one).includes(id))?.id ?? id;

  // The same diagram can be on the board more than once.
  const byKey = participants.filter(({ key }) => key === id);
  const byName = participants.filter(({ figures }) => {
    return figures.some(({ textId }) => textId && nameIn(board, textId) === id.trim());
  });
  const found = byKey.length > 0 ? byKey : byName;
  if (found.length > 1) {
    const ids = found.map((one) => quoteId(one.id)).join(", ");
    throw new DiagramCodeError(`More than one participant is called ${quoteId(id)}: ${ids}.`);
  }
  return found[0]?.id ?? id;
}

export function participantOf(board: Board, id: string): Participant | undefined {
  return board.seen.participants.find((one) => one.id === id);
}

/**
 * Writes the name in both figures. They grow away from the messages when they can, and never over
 * one of them.
 */
export function renameParticipant(board: Board, participant: Participant, name: string): void {
  for (const figure of participant.figures) {
    const shape = board.get(figure.shapeId);
    const isTop = boxOf(shape).y <= participant.lifeline.from[1];
    const text = figure.textId ? board.find(figure.textId) : undefined;
    if (text && !text.containerId) {
      setActorName(board, participant, figure, text, name);
      continue;
    }
    const current = boxOf(shape);
    const incoming = messagesInto(board, current);
    const find = (taller: Box, fontSize: number) => {
      const sizes = WIDTHS.map((max) => {
        const lines = name.split("\n").flatMap((line) => wrap(line, max, fontSize));
        const { width, height } = sizeFor(lines.join("\n"), shape.type, fontSize);
        return {
          width: Math.max(width, current.width),
          height: Math.max(height, current.height),
        };
      });
      sizes.push({ width: current.width, height: taller.height });
      const [x] = participant.lifeline.from;
      const candidates = sizes.flatMap(({ width, height }) => {
        const [up, down] = [current.y + current.height - height, current.y];
        const left = Math.max(current.x + current.width - width, x - width);
        const xs = [current.x - (width - current.width) / 2, current.x, left];
        return (isTop ? [up, down] : [down, up]).flatMap((y) =>
          xs.map((at) => ({ x: at, y, width, height })),
        );
      });
      return candidates.find((one) => {
        const ends = incoming.map((message) => shortened(board, message, one));
        if (ends.includes("covered")) return false;
        const theirs = incoming.flatMap(({ id }) => [id, String(board.textIn(id)?.id)]);
        return isClear(board, participant, figure, shape, one, theirs);
      });
    };
    setBoundText(board, shape, name, {}, { owner: participant.id, find });
    const box = boxOf(board.get(figure.shapeId));
    for (const message of incoming) {
      const moved = shortened(board, message, box);
      if (!moved || moved === "covered") continue;
      board.update(message.id, pathOf(moved.points));
      if (moved.label) board.update(moved.label.id, { x: moved.label.x });
    }
  }
  trimLifeline(board, participant);
}

function setActorName(
  board: Board,
  participant: Participant,
  figure: ParticipantFigure,
  text: El,
  name: string,
): void {
  const fontSize = num(text.fontSize) || FONT_SIZE;
  const { x, y, width: before } = boxOf(text);
  const lines = name.split("\n");
  const options = [
    lines,
    ...WIDTHS.map((max) => {
      return lines.flatMap((line) => wrap(line, max, fontSize));
    }),
  ];
  for (const option of options) {
    const written = option.join("\n");
    const width = widthOf(written, fontSize);
    const box = { x: x + (before - width) / 2, y, width, height: option.length * fontSize * 1.25 };
    if (!isClear(board, participant, figure, text, box)) continue;
    const groups = board.around(text);
    board.update(String(text.id), { text: written, originalText: written, ...box });
    growGroups(board, groups, box);
    return;
  }
  throw noRoom(participant.id);
}

/** A message that ends at the box of a participant, because it creates it. */
type Incoming = { id: string; from: Point; to: Point };

function messagesInto(board: Board, box: Box): Incoming[] {
  return board.all().flatMap((el): Incoming[] => {
    const segments = el.type === "arrow" && !endsOf(el).some(Boolean) ? segmentsOf(el) : [];
    if (segments.length !== 1) return [];
    const [[from, to]] = segments;
    const [x, y] = to;
    const touches = overlaps(grow(box, TOUCH), { x, y, width: 0, height: 0 });
    return touches && !crosses([from, to], box) ? [{ id: String(el.id), from, to }] : [];
  });
}

/** Where that message ends when the box grows. Nothing when it stays as it is. */
function shortened(board: Board, { id, from, to }: Incoming, box: Box) {
  const text = board.textIn(id);
  const at = text && boxOf(text);
  if (!crosses([from, to], box)) return at && overlaps(at, box) ? "covered" : undefined;
  const end = entryPoint([from, to], box);
  if (!end) return "covered";
  const x = at ? at.x + (end[0] - to[0]) / 2 : 0;
  // Both the head of the arrow and its text need some room.
  const room = at ? at.width + MIN_MESSAGE : MIN_MESSAGE;
  if (Math.abs(end[0] - from[0]) < room) return "covered";
  return { points: [from, end], label: text && { id: String(text.id), x } };
}

/** Whether nothing else is in this box, not even a message, which is only a line. */
function isClear(
  board: Board,
  { lifeline, markIds }: Participant,
  { partIds }: ParticipantFigure,
  el: El,
  box: Box,
  /** What goes along with it. */
  alongside: readonly string[] = [],
): boolean {
  const own = new Set([...partIds, lifeline.id, ...markIds, ...alongside]);
  const current = boxOf(el);
  const isBlocked = board.all().some((other) => {
    if (!isLinear(other) || own.has(String(other.id))) return false;
    return segmentsOf(other).some(
      (line) => crosses(line, grow(box, GAP)) && !crosses(line, current),
    );
  });
  const coversBar = () =>
    markIds.some((id) => {
      const mark = board.find(id);
      return mark && !isLinear(mark) && overlaps(box, boxOf(mark));
    });
  if (isBlocked || coversBar()) return false;
  return fits(board, el, box, own);
}

/** A name that got taller covers the ends of the line. */
function trimLifeline(board: Board, { figures, lifeline }: Participant): void {
  if (!board.has(lifeline.id)) return;
  let [[x, top], [, bottom]] = [lifeline.from, lifeline.to];
  for (const { shapeId, textId } of figures) {
    for (const el of [board.get(shapeId), textId ? board.find(textId) : undefined]) {
      if (!el) continue;
      const box = boxOf(el);
      if (box.y <= top && box.y + box.height > top) top = box.y + box.height;
      if (box.y < bottom && box.y + box.height >= bottom) bottom = box.y;
    }
  }
  if (top === lifeline.from[1] && bottom === lifeline.to[1]) return;
  const path: Point[] = [
    [x, top],
    [x, bottom],
  ];
  board.update(lifeline.id, pathOf(path));
}

function nameIn(board: Board, textId: string): string | undefined {
  const el = board.find(textId);
  return el && String(el.originalText ?? el.text).trim();
}
