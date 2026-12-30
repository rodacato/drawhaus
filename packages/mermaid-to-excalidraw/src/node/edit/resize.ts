import { isLinear, type Board } from "./board.js";
import {
  boxOf,
  entryPoint,
  grow,
  overlaps,
  middleOf,
  num,
  pointsOf,
  type Box,
  type El,
  type Point,
} from "./geometry.js";

export const PADDING = 5;

/** Gives a shape another box. Its title, its text and the arrows that end at it go along. */
export function setBox(board: Board, id: string, box: Box): void {
  const before = boxOf(board.get(id));
  board.update(id, { ...box });

  const title = board.titleOf(id);
  if (title) {
    const dx = box.x + box.width / 2 - before.x - before.width / 2;
    const dy = box.y - before.y;
    for (const el of [title, board.textIn(String(title.id))]) if (el) shift(board, el, dx, dy);
  }
  const text = board.textIn(id);
  if (text) board.update(String(text.id), placeIn(board.get(id), text));

  for (const el of [...board.all()]) if (isLinear(el)) reattach(board, el, id, before, box);
}

/** The part of the width and the height of a shape where its text fits. */
export function innerRatio(type: unknown): number {
  return type === "ellipse" ? Math.SQRT1_2 : type === "diamond" ? 0.5 : 1;
}

/** Where a text goes in its shape, with the alignment that it has. */
export function placeIn(container: El, text: El): { x: number; y: number } {
  const box = boxOf(container);
  const ratio = innerRatio(container.type);
  const place = (start: number, length: number, size: number, align: unknown) => {
    const inset = (length * (1 - ratio)) / 2 + PADDING;
    if (align === "left" || align === "top") return start + inset;
    if (align === "right" || align === "bottom") return start + length - inset - size;
    return start + (length - size) / 2;
  };
  return {
    x: place(box.x, box.width, num(text.width), text.textAlign),
    y: place(box.y, box.height, num(text.height), text.verticalAlign),
  };
}

function shift(board: Board, el: El, dx: number, dy: number): void {
  if (dx !== 0 || dy !== 0) board.update(String(el.id), { x: num(el.x) + dx, y: num(el.y) + dy });
}

/** Moves the end of an arrow that a larger box now covers to the border of the box. */
function reattach(board: Board, arrow: El, id: string, before: Box, box: Box): void {
  const moved = reattached(board, arrow, id, before, box);
  if (!moved || moved === "covered") return;
  board.update(String(arrow.id), pathOf(moved.points));
  for (const { text, dx, dy } of moved.texts) shift(board, text, dx, dy);
}

type Moved = { points: Point[]; isLoop?: boolean; texts: { text: El; dx: number; dy: number }[] };

/** Where an arrow and its texts go when a shape takes this box. Nothing when they stay. */
export function reattached(
  board: Board,
  arrow: El,
  id: string,
  from: Box,
  box: Box,
): Moved | "covered" | undefined {
  const [atStart, atEnd] = [arrow.startBinding, arrow.endBinding].map(
    (binding) => (binding as El | null | undefined)?.elementId === id,
  );
  if (!atStart && !atEnd) return undefined;
  if (atStart && atEnd) return withLoop(board, arrow, from, box);

  const [x, y] = [num(arrow.x), num(arrow.y)];
  const points = pointsOf(arrow).map(([px, py]): Point => [x + px, y + py]);
  const before = middleOf(points);
  if (atStart) points.reverse();
  const isCovered = ([px, py]: Point) =>
    overlaps(grow(box, -2), { x: px, y: py, width: 0, height: 0 });
  const [oldX, oldY] = points[points.length - 1];
  if (!isCovered([oldX, oldY])) return undefined;
  // The larger box can also cover the last bends.
  while (points.length > 2 && isCovered(points[points.length - 2])) points.pop();
  const border = entryPoint([points[points.length - 2], points[points.length - 1]], box);
  if (!border) return "covered";

  points[points.length - 1] = border;
  if (atStart) points.reverse();
  const after = middleOf(points);
  const terminals = board.terminalsOf(String(arrow.id));
  const label = board.textIn(String(arrow.id));
  return {
    points,
    texts: [
      ...(atStart ? terminals.start : terminals.end).map((textId) => {
        return { text: board.get(textId), dx: border[0] - oldX, dy: border[1] - oldY };
      }),
      ...(label ? [{ text: label, dx: after[0] - before[0], dy: after[1] - before[1] }] : []),
    ],
  };
}

/** An arrow from a shape to itself stays at the same border. */
function withLoop(board: Board, arrow: El, before: Box, box: Box): Moved | undefined {
  const points = pointsOf(arrow).map(([x, y]): Point => [num(arrow.x) + x, num(arrow.y) + y]);
  const middle = points[Math.floor(points.length / 2)];
  const sides = [
    {
      out: middle[0] - before.x - before.width,
      dx: box.x + box.width - before.x - before.width,
      dy: 0,
    },
    { out: before.x - middle[0], dx: box.x - before.x, dy: 0 },
    {
      out: middle[1] - before.y - before.height,
      dx: 0,
      dy: box.y + box.height - before.y - before.height,
    },
    { out: before.y - middle[1], dx: 0, dy: box.y - before.y },
  ];
  const { dx, dy } = sides.reduce((best, side) => (side.out > best.out ? side : best));
  if (dx === 0 && dy === 0) return undefined;
  const { start, end } = board.terminalsOf(String(arrow.id));
  const label = board.textIn(String(arrow.id));
  const texts = [
    ...start.map((id) => board.get(id)),
    ...end.map((id) => board.get(id)),
    ...(label ? [label] : []),
  ];
  return {
    points: points.map(([x, y]) => [x + dx, y + dy]),
    isLoop: true,
    texts: texts.map((text) => ({ text, dx, dy })),
  };
}

/** The place, size and points of a line, from the points where they are on the board. */
export function pathOf(path: Point[]): Box & { points: Point[] } {
  const [x, y] = path[0];
  const points = path.map(([px, py]): Point => [px - x, py - y]);
  const [xs, ys] = [0, 1].map((axis) => points.map((point) => point[axis]));
  return { x, y, width: spread(xs), height: spread(ys), points };
}

function spread(values: number[]): number {
  let [min, max] = [Infinity, -Infinity];
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return max - min;
}
