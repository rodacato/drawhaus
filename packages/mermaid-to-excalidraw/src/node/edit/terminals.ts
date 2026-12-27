import { converterId, areOfOtherImports } from "@drawhaus/helpers";
import { endsOf, isLinear, isLooseText, isShape, type Board } from "./board.js";
import { boxOf, holds, num, pointsOf, type Box, type El, type Point } from "./geometry.js";

/** The texts at the two ends of a relation, such as the "1" and the "0..*" of a class diagram. */
export type Terminals = { start: string[]; end: string[] };

type End = { id: string; side: "start" | "end"; point: Point; near: number };

/** Where the converter puts them, which tells apart the ones of arrows that end close together. */
const GAP_X = 9;
const GAP_Y = 4;
const NEAR = 16;
const NEAR_LOOP = 30;

/** Those texts are loose, so each one goes to the end of an arrow where it fits best. */
export function findTerminals(board: Board): Map<string, Terminals> {
  const found = new Map<string, Terminals>();
  const converted = board.all().filter((el) => isLooseText(el) && isConverted(el));
  if (converted.length === 0) return found;
  const holders = board.all().filter((el) => isShape(el) && !board.holdsShapes(el));
  const texts = converted.filter((text) => !holders.some((el) => holds(boxOf(el), boxOf(text))));
  if (texts.length === 0) return found;

  const arrows = board.all().filter((el) => isLinear(el) && endsOf(el).some(Boolean));
  const ends = arrows.flatMap((el): End[] => {
    const points = pointsOf(el);
    const [id, from, to] = [String(el.id), ...endsOf(el)];
    return points.flatMap(([x, y], i): End[] => {
      const point: Point = [num(el.x) + x, num(el.y) + y];
      if (i === points.length - 1) return [{ id, side: "end", point, near: NEAR }];
      // The name of a relation from a class to itself is beside its loop.
      if (from === to && i > 0) return [{ id, side: "start", point, near: NEAR_LOOP }];
      return i === 0 ? [{ id, side: "start", point, near: NEAR }] : [];
    });
  });
  for (const text of texts) {
    board.checkTime();
    const box = boxOf(text);
    let closest: { end: End; misplaced: number } | undefined;
    for (const end of ends) {
      if (areOfOtherImports(end.id, text.id)) continue;
      const [dx, dy] = gapTo(end.point, box);
      if (Math.hypot(dx, dy) > end.near) continue;
      const misplaced = Math.abs(dx - GAP_X) + Math.abs(dy - GAP_Y);
      if (misplaced < (closest?.misplaced ?? Infinity)) closest = { end, misplaced };
    }
    if (!closest) continue;
    const { id, side } = closest.end;
    const terminals = found.get(id) ?? { start: [], end: [] };
    terminals[side].push(String(text.id));
    found.set(id, terminals);
  }
  return found;
}

/** The converter names a text after what it says. The editor gives a random id to what a person writes. */
export function isConverted(el: El): boolean {
  return /^text:/.test(converterId(el.id));
}

function gapTo([x, y]: Point, box: Box): [number, number] {
  return [
    Math.max(box.x - x, 0, x - box.x - box.width),
    Math.max(box.y - y, 0, y - box.y - box.height),
  ];
}
