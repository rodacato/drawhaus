import { converterId, areOfOtherImports } from "./converter-ids.js";

type RawElement = Record<string, unknown>;
type Point = [number, number];
type Line = { id: string; from: Point; to: Point };

/** One of the two drawings of a participant: a box, or the head, lines and name of an actor. */
export interface ParticipantFigure {
  shapeId: string;
  /** The text that holds the name, when it is there. */
  textId?: string;
  partIds: string[];
}

export interface Participant {
  /** The name in the code of the diagram, which its ids start with. */
  key: string;
  /** The element that stands for the whole participant. */
  id: string;
  /** The top one, the bottom one, or both. */
  figures: ParticipantFigure[];
  lifeline: Line;
  /** The bars of its activations and the cross of its end. */
  markIds: string[];
}

const FIGURE_ID = /^(.+)-(top|bottom)((?:-\d+)*)$/;
/** What the converter calls the shapes and lines without a text. */
const UNNAMED = /^(?:rectangle|line)(?:~\d+)?$/;
const NEAR_X = 12;
/** The converter leaves some room between a small figure and its line. */
const NEAR_Y = 60;
const MAX_ACTIVATION_WIDTH = 16;
const MAX_CROSS_SIZE = 16;
// Anyone who can edit a board decides what it holds, so the work has a limit.
const MAX_PARTICIPANTS = 200;

/**
 * Finds the participants of a sequence diagram from Mermaid, which draws each one twice, at both
 * ends of a line. The ids tell which figures go together, and the line that they are participants.
 */
export function findParticipants(elements: readonly RawElement[]): Participant[] {
  const groups = new Map<string, { top: RawElement[]; bottom: RawElement[] }>();
  const textIn = new Map<unknown, string>();
  for (const el of elements) {
    if (el.type === "text" && el.containerId) textIn.set(el.containerId, String(el.id));
    const [, key, side] = FIGURE_ID.exec(String(el.id)) ?? [];
    if (!key) continue;
    const group = groups.get(key) ?? { top: [], bottom: [] };
    group[side as "top" | "bottom"].push(el);
    groups.set(key, group);
  }
  if (groups.size === 0) return [];

  const lines = elements
    .filter((el) => el.type === "line" && !el.startBinding && !el.endBinding)
    .map(lineOf);
  const vertical = lines.filter(isLifeline);
  const bars = elements.filter((el) => isBar(el) && !textIn.has(el.id));

  return [...groups].slice(0, MAX_PARTICIPANTS).flatMap(([key, { top, bottom }]) => {
    const figures = [top, bottom].map((parts) => figureOf(parts, textIn));
    const isOurs = ({ id }: { id?: unknown }) => !areOfOtherImports(id, key);
    const lifeline = lifelineOf(vertical.filter(isOurs), boxOf(top), boxOf(bottom));
    const found = figures.filter((figure) => figure !== undefined);
    if (!lifeline || found.length === 0) return [];
    const markIds = [
      ...bars.filter((el) => isOurs(el) && isOn(lifeline, el)).map((el) => String(el.id)),
      ...lines.filter((line) => isOurs(line) && isCross(lifeline, line)).map((line) => line.id),
    ];
    return [{ key: converterId(key), id: found[0].shapeId, figures: found, lifeline, markIds }];
  });
}

function figureOf(
  parts: RawElement[],
  textIn: ReadonlyMap<unknown, string>,
): ParticipantFigure | undefined {
  const shape = parts.find((el) => el.type === "rectangle" || el.type === "ellipse");
  if (!shape) return undefined;
  const text = parts.find((el) => el.type === "text");
  const textId = textIn.get(shape.id) ?? (text && String(text.id));
  const partIds = parts.map((el) => String(el.id));
  return { shapeId: String(shape.id), textId, partIds };
}

type Box = { left: number; right: number; top: number; bottom: number };

function boxOf(parts: RawElement[]): Box | undefined {
  if (parts.length === 0) return undefined;
  const boxes = parts.map((el) => {
    const [x, y, width, height] = [el.x, el.y, el.width, el.height].map(number);
    return { left: x, right: x + width, top: y, bottom: y + height };
  });
  return {
    left: Math.min(...boxes.map((box) => box.left)),
    right: Math.max(...boxes.map((box) => box.right)),
    top: Math.min(...boxes.map((box) => box.top)),
    bottom: Math.max(...boxes.map((box) => box.bottom)),
  };
}

/** One end is enough, because a person can move a box away from its line. */
function lifelineOf(lines: Line[], top?: Box, bottom?: Box): Line | undefined {
  let best: { line: Line; ends: number; length: number } | undefined;
  for (const line of lines) {
    const [x] = line.from;
    const isUnder = (box: Box) => x >= box.left - NEAR_X && x <= box.right + NEAR_X;
    const meetsTop = top && isUnder(top) && isBetween(line.from[1], top.top, top.bottom + NEAR_Y);
    const meetsBottom =
      bottom && isUnder(bottom) && isBetween(line.to[1], bottom.top - NEAR_Y, bottom.bottom);
    const ends = Number(Boolean(meetsTop)) + Number(Boolean(meetsBottom));
    const length = line.to[1] - line.from[1];
    const isBetter = !best || ends > best.ends || (ends === best.ends && length > best.length);
    if (ends > 0 && isBetter) best = { line, ends, length };
  }
  return best?.line;
}

function isLifeline({ from, to }: Line): boolean {
  return Math.abs(from[0] - to[0]) <= 4 && to[1] - from[1] >= 30;
}

function isBar(el: RawElement): boolean {
  return (
    el.type === "rectangle" &&
    UNNAMED.test(converterId(el.id)) &&
    number(el.width) <= MAX_ACTIVATION_WIDTH
  );
}

function isOn({ from, to }: Line, el: RawElement): boolean {
  const center = number(el.x) + number(el.width) / 2;
  const [top, bottom] = [number(el.y), number(el.y) + number(el.height)];
  return Math.abs(center - from[0]) <= NEAR_X && top >= from[1] - 4 && bottom <= to[1] + 4;
}

/** The two short lines over the end of a participant that is destroyed. */
function isCross({ id, to: end }: Line, line: Line): boolean {
  const isClose = ([x, y]: Point) =>
    Math.abs(x - end[0]) <= MAX_CROSS_SIZE && Math.abs(y - end[1]) <= MAX_CROSS_SIZE;
  const [dx, dy] = [line.to[0] - line.from[0], line.to[1] - line.from[1]].map(Math.abs);
  if (line.id === id || !UNNAMED.test(converterId(line.id))) return false;
  return dx > 4 && dy > 4 && isClose(line.from) && isClose(line.to);
}

function lineOf(el: RawElement): Line {
  const points = Array.isArray(el.points) ? (el.points as unknown[]) : [];
  const at = (point: unknown): Point => {
    const [x, y] = Array.isArray(point) ? (point as unknown[]) : [];
    return [number(el.x) + number(x), number(el.y) + number(y)];
  };
  const ends =
    points.length > 1
      ? [at(points[0]), at(points.at(-1))]
      : [at([0, 0]), at([el.width, el.height])];
  const [from, to] = ends.sort((a, b) => a[1] - b[1]);
  return { id: String(el.id), from, to };
}

function isBetween(value: number, low: number, high: number): boolean {
  return value >= low && value <= high;
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
