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

/** The points of an arrow between two shapes, with a bend when something is in the way. */
export function route(board: Board, source: El, target: El): Point[] {
  const [a, b] = [centerOf(boxOf(source)), centerOf(boxOf(target))];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  const ends = [source.id, target.id];
  const obstacles = inTheWay(board, [source, target]);
  // How far each arrow that already joins the two goes from the straight line between them.
  const used = board
    .all()
    .filter((el) => isLinear(el) && ends.every((end) => endsOf(el).includes(end)))
    .map((el) => {
      const [mx, my] = middleOf(pointsOf(el));
      const [x, y] = [num(el.x) + mx, num(el.y) + my];
      return (x - (a[0] + b[0]) / 2) * nx + (y - (a[1] + b[1]) / 2) * ny;
    });
  const isFree = (bend: number) => used.every((other) => Math.abs(other - bend) >= 50);
  const bends = BENDS.filter(isFree);
  // The first ones can all be taken, and two arrows in one place look like one.
  for (let i = 0; bends.length === 0; i++) {
    const bend = 500 + i * 60;
    if (isFree(bend) || i === MAX_BENDS) bends.push(bend);
  }

  const paths = bends.map((bend): Point[] => {
    if (bend === 0) return [borderPoint(source, b), borderPoint(target, a)];
    const middle: Point = [(a[0] + b[0]) / 2 + nx * bend, (a[1] + b[1]) / 2 + ny * bend];
    return [borderPoint(source, middle), middle, borderPoint(target, middle)];
  });
  const clear = paths.find((path) =>
    path.slice(1).every((point, i) => !obstacles.some((box) => crosses([path[i], point], box))),
  );
  return clear ?? paths[0];
}
