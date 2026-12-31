import { endsOf, isLinear, type Board } from "./board.js";
import {
  borderPoint,
  boxOf,
  centerOf,
  crosses,
  distance,
  meets,
  middleOf,
  overlaps,
  type Box,
  type El,
  type Point,
} from "./geometry.js";
import { chainOf, segmentsOf, type Crossings } from "./placement.js";
import { inTheWay, route } from "./route.js";
import { FONT_SIZE, MAX_LINE, widthOf, wrap } from "./size.js";

/** How long all of the new shapes of an edit together can compare places. */
const MAX_COMPARE_MS = 300;

/** The other end of an arrow of a new shape, and the text of that arrow. */
export type Link = { id: string; label?: string };
type Line = { ends: unknown[]; parts: [Point, Point][] };

/** Compares places for what an edit adds, also with the arrows that are not on the board yet. */
export class Plan {
  private readonly start = performance.now();
  private readonly lines: Line[] = [];
  private readonly labels: Box[] = [];
  private placed = 0;

  constructor(
    private readonly board: Board,
    private readonly count: number,
  ) {}

  /** Remembers where an arrow will go. It says no while one of its ends has no place. */
  add({ from, to, label }: { from: string; to: string; label?: string }): boolean {
    const [source, target] = [this.board.find(from), this.board.find(to)];
    if (!source || !target || from === to) return false;
    if (this.isLate(this.placed + 1)) return true;
    const path = route(this.board, source, target);
    this.lines.push({ ends: [from, to], parts: partsOf(path) });
    if (label) this.labels.push(labelAt(path, label));
    return true;
  }

  /** For when the arrows are on the board. */
  clear(): void {
    this.lines.length = 0;
    this.labels.length = 0;
  }

  /** Counts what the arrows between a new shape and these ones would go through. */
  crossingsOf(newId: string, wanted: Link[], group: El | undefined): Crossings {
    // Each new shape has its share of the time, so the last ones are compared too.
    const turn = ++this.placed;
    if (this.isLate(turn)) return () => undefined;
    const { board } = this;
    // The arrows have to go through the border of the group that will hold the shape.
    const around = group ? chainOf(board, group) : [];
    const all = board.all();
    const isOnArrow = (el: El) =>
      typeof el.containerId === "string" && board.find(el.containerId)?.type === "arrow";
    const texts = [
      ...all.filter((el) => el.type === "text" && isOnArrow(el)).map(boxOf),
      ...this.labels,
    ];
    const lines = [
      ...all.filter(isLinear).map((el): Line => ({ ends: endsOf(el), parts: segmentsOf(el) })),
      ...this.lines,
    ];
    const everyPart = lines.flatMap(({ parts }) => parts);
    const planned = this.lines.flatMap(({ parts }) => parts);
    const links = [...new Map(wanted.map((link) => [link.id, link])).values()].flatMap((link) => {
      const end = board.find(link.id);
      if (!end) return [];
      const others = lines.filter(({ ends }) => !ends.includes(end.id));
      return [
        {
          end,
          label: link.label,
          shapes: inTheWay(board, [end], around),
          parts: others.flatMap(({ parts }) => parts),
        },
      ];
    });
    const middles = links.map(({ end }) => centerOf(boxOf(end)));

    return (box) => {
      if (this.isLate(turn)) return undefined;
      const [first, second] = middles.map((middle) => distance(middle, centerOf(box)));
      const detour = middles.length < 2 ? 0 : first + second - distance(middles[0], middles[1]);
      const found = { shapes: 0, lines: 0, detour };
      const shape = { id: newId, type: "rectangle", ...box };
      const ownLabels: Box[] = [];
      if (planned.some((part) => crosses(part, box))) found.lines++;
      if (this.labels.some((label) => overlaps(label, box))) found.lines++;
      for (const { end, label, shapes, parts } of links) {
        let path = [borderPoint(shape, centerOf(boxOf(end))), borderPoint(end, centerOf(box))];
        if (isBlocked(path, shapes)) {
          // The arrow can still go around it, which reads worse than a straight one.
          path = route(board, shape, end);
          if (isBlocked(path, shapes)) found.shapes++;
          else found.lines++;
        }
        if (isBlocked(path, texts)) found.lines++;
        const own = partsOf(path);
        if (parts.some((part) => own.some((line) => meets(line, part)))) found.lines++;
        if (!label) continue;
        const text = labelAt(path, label);
        const under = [...shapes, box, boxOf(end), ...texts, ...ownLabels];
        if (under.some((other) => overlaps(text, other))) found.lines++;
        if (everyPart.some((part) => crosses(part, text))) found.lines++;
        ownLabels.push(text);
      }
      return found;
    };
  }

  private isLate(turn: number): boolean {
    const share = Math.min(turn / Math.max(this.count, 1), 1);
    return performance.now() - this.start > MAX_COMPARE_MS * share;
  }
}

function partsOf(path: Point[]): [Point, Point][] {
  return path.slice(1).map((point, i) => [path[i], point]);
}

function isBlocked(path: Point[], boxes: Box[]): boolean {
  return partsOf(path).some((part) => boxes.some((box) => crosses(part, box)));
}

/** Where the text of an arrow goes. */
function labelAt(path: Point[], label: string): Box {
  const lines = label.split("\n").flatMap((line) => wrap(line, MAX_LINE, FONT_SIZE));
  const [width, height] = [widthOf(lines.join("\n"), FONT_SIZE), lines.length * FONT_SIZE * 1.25];
  const [x, y] = middleOf(path);
  return { x: x - width / 2, y: y - height / 2, width, height };
}
