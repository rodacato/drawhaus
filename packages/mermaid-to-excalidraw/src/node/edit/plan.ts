import { expandLabels } from "@drawhaus/helpers";
import { endsOf, isLinear, type Board } from "./board.js";
import {
  borderPoint,
  boxOf,
  centerOf,
  crosses,
  distance,
  grow,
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
/** The part of the steps to find where the planned arrows go. The rest is to compare places. */
const PLAN_SHARE = 0.3;

// In steps of distance: how much further a shape goes to keep its arrows away from each thing.
const TEXT_COST = 10;
const BEND_COST = 8;
const ARROW_COST = 7;
const NEAR_COST = 7;
/** What it takes to measure a text. */
const LABEL_STEPS = 200;
/** An arrow closer than this to a box looks as if it touched it. */
const CLEARANCE = 8;

/** The other end of an arrow of a new shape, and the text of that arrow. */
export type Link = { id: string; label?: string };
type Edge = { from: string; to: string; label?: string };
type Part = { ends: unknown[]; line: [Point, Point] };

/** Compares places for what an edit adds, also with the arrows that are not on the board yet. */
export class Plan {
  private lines: PlannedLine[] = [];
  private labels: Box[] = [];
  private placed = 0;
  private readonly steps = { plan: 0, compare: 0 };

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
      const path = this.canTake("plan", this.board.all().length * 20, this.placed + 1)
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
    if (!this.canTake("compare", all.length * (others.length + 2) * 12, turn))
      return () => undefined;

    // The arrows have to go through the border of the group that will hold the shape.
    const around = group ? chainOf(board, group) : [];
    const shapesFor = new Map(others.map((end) => [end, inTheWay(board, [end], around)]));
    const nearFor = new Map(
      [...shapesFor].map(([end, shapes]) => [end, shapes.map((shape) => grow(shape, CLEARANCE))]),
    );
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
      if (!this.canTake("compare", planned.length + this.labels.length, turn)) return undefined;
      const [first, second] = middles.map((middle) => distance(middle, centerOf(box)));
      const detour = middles.length < 2 ? 0 : first + second - distance(middles[0], middles[1]);
      const found = { shapes: 0, cost: 0, detour };
      const shape = { ...added, ...box };
      const own: PlannedLine[] = [];
      const ownTexts: Box[] = [];
      if (planned.some(({ line }) => crosses(line, box))) found.cost += BEND_COST;
      if (this.labels.some((label) => overlaps(label, box))) found.cost += TEXT_COST;
      for (const [i, end] of ends.entries()) {
        const shapes = shapesFor.get(end) ?? [];
        const steps = shapes.length * 2 + texts.length + parts.length * 2;
        if (!this.canTake("compare", steps, turn)) return undefined;
        let path = straight(shape, end);
        if (isBlocked(path, shapes) || ends.indexOf(end) < i) {
          // The arrow can still go around it, which reads worse than a straight one.
          if (!this.canTake("compare", shapes.length * 8, turn)) return undefined;
          path = pathBetween(shape, end, shapes, own);
          if (isBlocked(path, shapes)) found.shapes++;
          else found.cost += BEND_COST;
        }
        if (isBlocked(path, nearFor.get(end) ?? [])) found.cost += NEAR_COST;
        own.push({ ends: [added.id, end.id], path });
        if (isBlocked(path, texts)) found.cost += TEXT_COST;
        const isMet = ({ ends, line }: Part) =>
          !ends.includes(end.id) && partsOf(path).some((part) => meets(part, line));
        if (parts.some(isMet)) found.cost += ARROW_COST;
        const { label } = known[i];
        if (!label) continue;
        if (!this.canTake("compare", LABEL_STEPS + steps, turn)) return undefined;
        const text = textBoxOn(path, label);
        const under = [...shapes, box, boxOf(end), ...texts, ...ownTexts];
        if (under.some((other) => overlaps(text, other))) found.cost += TEXT_COST;
        if (parts.some(({ line }) => crosses(line, text))) found.cost += TEXT_COST;
        ownTexts.push(text);
      }
      return found;
    };
  }

  private canTake(use: "plan" | "compare", steps: number, turn: number): boolean {
    const share = Math.min(turn / Math.max(this.count, 1), 1);
    const limit = MAX_STEPS * (use === "plan" ? PLAN_SHARE : 1 - PLAN_SHARE);
    if (this.steps[use] + steps > limit * share || this.board.isHalfTimeGone()) return false;
    this.steps[use] += steps;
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
