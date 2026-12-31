import { endsOf, isLinear, isLooseText, isShape, type Board } from "./board.js";
import {
  borderPoint,
  boxOf,
  centerOf,
  crosses,
  holds,
  middleOf,
  num,
  pointsOf,
  type Box,
  type El,
  type Point,
} from "./geometry.js";

/** An arrow that is not on the board yet. */
export type PlannedLine = { ends: unknown[]; path: Point[] };

const MAX_BENDS = 200;
const BENDS = [0, 60, -60, 120, -120, 200, -200, 300, -300, 400, -400];

/** What an arrow between these shapes should not go through. The boxes around them do not count. */
export function inTheWay(board: Board, ends: El[], groups: El[] = []): Box[] {
  const ignored = new Set([...ends, ...groups].map((el) => el.id));
  return board
    .all()
    .filter((el) => (isShape(el) || isLooseText(el)) && !ignored.has(el.id))
    .map(boxOf)
    .filter((box) => !ends.some((end) => holds(box, boxOf(end)) || holds(boxOf(end), box)));
}

/** The points of an arrow between two shapes of the board, with a bend when something is in the way. */
export function route(board: Board, source: El, target: El, planned: PlannedLine[] = []): Point[] {
  const joined = board.all().flatMap((el): Point[] => {
    if (!isLinear(el) || !joinsBoth(endsOf(el), source, target)) return [];
    const [x, y] = middleOf(pointsOf(el));
    return [[num(el.x) + x, num(el.y) + y]];
  });
  return pathBetween(source, target, inTheWay(board, [source, target]), planned, joined);
}

/** The same, for who knows what is in the way. `joined` has the middle of each arrow between the two. */
export function pathBetween(
  source: El,
  target: El,
  obstacles: Box[],
  planned: PlannedLine[],
  joined: Point[] = [],
): Point[] {
  const [a, b] = [centerOf(boxOf(source)), centerOf(boxOf(target))];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  const middles = [
    ...joined,
    ...planned
      .filter((line) => joinsBoth(line.ends, source, target))
      .map((line) => middleOf(line.path)),
  ];
  // How far each of those arrows goes from the straight line between the two.
  const used = middles.map(([x, y]) => (x - (a[0] + b[0]) / 2) * nx + (y - (a[1] + b[1]) / 2) * ny);
  const isFree = (bend: number) => used.every((other) => Math.abs(other - bend) >= 50);
  const bends = BENDS.filter(isFree);
  // The first ones can all be taken, and two arrows in one place look like one.
  for (let i = 0; bends.length === 0; i++) {
    const bend = 500 + i * 60;
    if (isFree(bend) || i === MAX_BENDS) bends.push(bend);
  }

  const pathFor = (bend: number): Point[] => {
    if (bend === 0) return [borderPoint(source, b), borderPoint(target, a)];
    const middle: Point = [(a[0] + b[0]) / 2 + nx * bend, (a[1] + b[1]) / 2 + ny * bend];
    return [borderPoint(source, middle), middle, borderPoint(target, middle)];
  };
  for (const bend of bends) {
    const path = pathFor(bend);
    const isClear = path
      .slice(1)
      .every((point, i) => !obstacles.some((box) => crosses([path[i], point], box)));
    if (isClear) return path;
  }
  return pathFor(bends[0]);
}

function joinsBoth(ends: unknown[], source: El, target: El): boolean {
  return ends.includes(source.id) && ends.includes(target.id);
}
