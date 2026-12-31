import { expandLabels } from "@drawhaus/helpers";
import { endsOf, isLinear, type Board } from "./board.js";
import {
  borderPoint,
  boxOf,
  centerOf,
  crosses,
  distance,
  meets,
  overlaps,
  type Box,
  type El,
  type Point,
} from "./geometry.js";
import { chainOf, segmentsOf, type Crossings } from "./placement.js";
import { pathOf } from "./resize.js";
import { inTheWay, pathBetween, route, type PlannedLine } from "./route.js";

/** What all of the new shapes together can compare. In steps, so an edit always ends the same. */
const MAX_STEPS = 2_000_000;

/** The other end of an arrow of a new shape, and the text of that arrow. */
export type Link = { id: string; label?: string };
type Edge = { from: string; to: string; label?: string };
type Part = { ends: unknown[]; line: [Point, Point] };

/** Compares places for what an edit adds, also with the arrows that are not on the board yet. */
export class Plan {
  private lines: PlannedLine[] = [];
  private labels: Box[] = [];
  private placed = 0;
  private steps = 0;

  constructor(
    private readonly board: Board,
    private readonly count: number,
  ) {}

  /** Finds again where these arrows will go, because each new shape can be in the way of others. */
  expect(edges: Edge[]): void {
    this.lines = [];
    this.labels = [];
    for (const { from, to, label } of edges) {
      const [source, target] = [this.board.find(from), this.board.find(to)];
      if (!source || !target || from === to) continue;
      const path = this.canTake(this.board.all().length * 20, this.placed + 1)
        ? route(this.board, source, target, this.lines)
        : straight(source, target);
      this.lines.push({ ends: [from, to], path });
      if (label) this.labels.push(textBoxOn(path, label));
    }
  }

  /** Counts what the arrows between a new shape and these ones would go through. */
  crossingsOf(added: { id: string; type: string }, links: Link[], group?: El): Crossings {
    // Each new shape has its share, so the last ones are compared too.
    const turn = ++this.placed;
    const { board } = this;
    const all = board.all();
    const known = links.flatMap(({ id, label }) => {
      const end = board.find(id);
      return end ? [{ end, label }] : [];
    });
    const ends = known.map(({ end }) => end);
    const others = [...new Set(ends)];
    if (!this.canTake(all.length * (others.length + 2) * 12, turn)) return () => undefined;

    // The arrows have to go through the border of the group that will hold the shape.
    const around = group ? chainOf(board, group) : [];
    const shapesFor = new Map(others.map((end) => [end, inTheWay(board, [end], around)]));
    const isOnArrow = (el: El) =>
      typeof el.containerId === "string" && board.find(el.containerId)?.type === "arrow";
    const texts = [
      ...all.filter((el) => el.type === "text" && isOnArrow(el)).map(boxOf),
      ...this.labels,
    ];
    const planned = this.lines.flatMap(({ ends, path }): Part[] =>
      partsOf(path).map((line) => ({ ends, line })),
    );
    const parts = [
      ...all.filter(isLinear).flatMap((el): Part[] => {
        const own = endsOf(el);
        return segmentsOf(el).map((line) => ({ ends: own, line }));
      }),
      ...planned,
    ];
    const middles = others.map((end) => centerOf(boxOf(end)));

    return (box) => {
      if (!this.canTake(planned.length + this.labels.length, turn)) return undefined;
      const [first, second] = middles.map((middle) => distance(middle, centerOf(box)));
      const detour = middles.length < 2 ? 0 : first + second - distance(middles[0], middles[1]);
      const found = { shapes: 0, lines: 0, detour };
      const shape = { ...added, ...box };
      const own: PlannedLine[] = [];
      const ownTexts: Box[] = [];
      if (planned.some(({ line }) => crosses(line, box))) found.lines++;
      if (this.labels.some((label) => overlaps(label, box))) found.lines++;
      for (const [i, end] of ends.entries()) {
        const shapes = shapesFor.get(end) ?? [];
        if (!this.canTake(shapes.length + texts.length + parts.length * 2, turn)) return undefined;
        let path = straight(shape, end);
        if (isBlocked(path, shapes) || ends.indexOf(end) < i) {
          // The arrow can still go around it, which reads worse than a straight one.
          if (!this.canTake(shapes.length * 8, turn)) return undefined;
          path = pathBetween(shape, end, shapes, own);
          if (isBlocked(path, shapes)) found.shapes++;
          else found.lines++;
        }
        own.push({ ends: [added.id, end.id], path });
        if (isBlocked(path, texts)) found.lines++;
        const isMet = ({ ends, line }: Part) =>
          !ends.includes(end.id) && partsOf(path).some((part) => meets(part, line));
        if (parts.some(isMet)) found.lines++;
        const { label } = known[i];
        if (!label) continue;
        const text = textBoxOn(path, label);
        const under = [...shapes, box, boxOf(end), ...texts, ...ownTexts];
        if (under.some((other) => overlaps(text, other))) found.lines++;
        if (parts.some(({ line }) => crosses(line, text))) found.lines++;
        ownTexts.push(text);
      }
      return found;
    };
  }

  private canTake(steps: number, turn: number): boolean {
    const share = Math.min(turn / Math.max(this.count, 1), 1);
    if (this.steps + steps > MAX_STEPS * share) return false;
    this.steps += steps;
    return true;
  }
}

function straight(source: El, target: El): Point[] {
  return [
    borderPoint(source, centerOf(boxOf(target))),
    borderPoint(target, centerOf(boxOf(source))),
  ];
}

function partsOf(path: Point[]): [Point, Point][] {
  return path.slice(1).map((point, i) => [path[i], point]);
}

function isBlocked(path: Point[], boxes: Box[]): boolean {
  return partsOf(path).some((part) => boxes.some((box) => crosses(part, box)));
}

/** Where the board draws the text of an arrow. */
function textBoxOn(path: Point[], label: string): Box {
  const arrow = { id: "arrow", type: "arrow", ...pathOf(path), label: { text: label } };
  return boxOf(expandLabels([arrow], () => "text")[1] as El);
}
