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

const PADDING = 5;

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

  for (const el of [...board.all()]) if (isLinear(el)) reattach(board, el, id, box);
}

/** Where a text goes in its shape, with the alignment that it has. */
export function placeIn(container: El, text: El): { x: number; y: number } {
  const box = boxOf(container);
  const ratio =
    container.type === "ellipse" ? Math.SQRT1_2 : container.type === "diamond" ? 0.5 : 1;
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
function reattach(board: Board, arrow: El, id: string, box: Box): void {
  const [atStart, atEnd] = [arrow.startBinding, arrow.endBinding].map(
    (binding) => (binding as El | null | undefined)?.elementId === id,
  );
  if (atStart === atEnd) return;

  const [x, y] = [num(arrow.x), num(arrow.y)];
  const points = pointsOf(arrow).map(([px, py]): Point => [x + px, y + py]);
  const before = middleOf(points);
  const [end, next] = atStart ? [0, 1] : [points.length - 1, points.length - 2];
  const [px, py] = points[end];
  if (!overlaps(grow(box, -2), { x: px, y: py, width: 0, height: 0 })) return;
  const border = entryPoint([points[next], points[end]], box);
  if (!border) return;

  points[end] = border;
  board.update(String(arrow.id), pathOf(points));
  const text = board.textIn(String(arrow.id));
  const after = middleOf(points);
  if (text) shift(board, text, after[0] - before[0], after[1] - before[1]);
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
