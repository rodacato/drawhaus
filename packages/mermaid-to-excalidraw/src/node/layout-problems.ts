import {
  boxOf,
  centerOf,
  crosses,
  grow,
  holds,
  num,
  overlaps,
  pointsOf,
  type Box,
  type El,
  type Point,
} from "./edit/geometry.js";

export type LayoutProblem =
  | { kind: "overlap"; ids: [string, string] }
  | { kind: "text-overflow"; ids: [string] }
  | { kind: "small-text"; ids: [string] }
  | { kind: "crossing"; ids: [arrow: string, shape: string] }
  /** The text of an arrow is over a shape, a loose text, another arrow or its text. */
  | { kind: "label"; ids: [arrow: string, other: string] };

const SOLID = new Set(["rectangle", "ellipse", "diamond", "stickynote", "image", "embeddable"]);
/** Shapes that only touch, or an arrow that brushes a corner, still read well. */
const SLACK = 6;
/** The part of the width and the height of a shape where its text fits. */
const ROOM: Record<string, number> = { ellipse: Math.SQRT1_2, diamond: 0.5 };
/** How the converter names the title of a group, after the id of the group. */
const TITLE = "__title";
/** The smallest size that the editor offers. */
const MIN_FONT_SIZE = 16;
// Anyone who can edit a board decides what it holds, and this runs in the thread of the server.
const MAX_STEPS = 1_000_000;
const MAX_PROBLEMS = 100;

type Shape = { id: string; el: El; box: Box };

/**
 * What makes a drawing hard to read: shapes over each other, text that does not fit, arrows that go
 * through a shape that they do not connect, and the text of an arrow over something else. `among` keeps only what involves those ids.
 */
export function layoutProblems(
  elements: readonly unknown[],
  among?: ReadonlySet<string>,
): LayoutProblem[] {
  const live = (elements as El[]).filter((el) => el && !el.isDeleted && typeof el.id === "string");
  return [...shapeProblems(live, among), ...labelProblems(live, among)].slice(0, MAX_PROBLEMS);
}

function shapeProblems(live: El[], among?: ReadonlySet<string>): LayoutProblem[] {
  const shapes = live
    .filter((el) => SOLID.has(String(el.type)) && !num(el.angle))
    .map((el): Shape => ({ id: String(el.id), el, box: boxOf(el) }));
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  const matters = (...ids: unknown[]) => !among || ids.some((id) => among.has(String(id)));
  const problems: LayoutProblem[] = [];
  let steps = 0;

  for (const [i, a] of shapes.entries()) {
    for (const b of shapes.slice(i + 1)) {
      if (++steps > MAX_STEPS || problems.length >= MAX_PROBLEMS) return problems;
      if (!matters(a.id, b.id) || holds(a.box, b.box) || holds(b.box, a.box)) continue;
      if (overlaps(core(a), core(b))) problems.push({ kind: "overlap", ids: [a.id, b.id] });
    }
  }

  const arrows = new Set(live.filter((el) => el.type === "arrow").map((el) => String(el.id)));
  for (const text of live) {
    const holder = String(text.containerId);
    if (text.type !== "text" || !(byId.has(holder) || arrows.has(holder))) continue;
    if (!matters(holder, text.id) || !(num(text.fontSize) > 0)) continue;
    if (num(text.fontSize) < MIN_FONT_SIZE) problems.push({ kind: "small-text", ids: [holder] });
    if (problems.length >= MAX_PROBLEMS) return problems;
  }

  for (const text of live) {
    const shape = text.type === "text" ? byId.get(String(text.containerId)) : undefined;
    if (!shape || !matters(shape.id, text.id)) continue;
    const room = ROOM[String(shape.el.type)] ?? 1;
    const { width, height } = boxOf(text);
    if (width > shape.box.width * room + SLACK || height > shape.box.height * room + SLACK) {
      problems.push({ kind: "text-overflow", ids: [shape.id] });
    }
  }

  const holders = new Set(
    shapes.filter((a) => shapes.some((b) => ++steps <= MAX_STEPS && contains(a, b))),
  );
  const groupOf = ({ id }: Shape) =>
    id.endsWith(TITLE) ? byId.get(id.slice(0, -TITLE.length)) : undefined;
  const obstacles = shapes.filter((shape) => !holders.has(shape) && !isMark(shape));
  const paths = new Map<string, { path: Point[]; bound: string[] }>();
  for (const arrow of live) {
    if (arrow.type !== "arrow" || num(arrow.angle)) continue;
    const [from, to] = [boundTo(arrow.startBinding), boundTo(arrow.endBinding)];
    // The messages of a sequence diagram and the marks of a timeline go over shapes on purpose.
    if (from && to) paths.set(String(arrow.id), { path: pathOf(arrow), bound: [from, to] });
  }
  for (const [id, { path, bound }] of paths) {
    const ends = [path[0], path[path.length - 1]];
    for (const shape of obstacles) {
      if ((steps += path.length) > MAX_STEPS || problems.length >= MAX_PROBLEMS) return problems;
      if (!matters(id, shape.id) || bound.includes(shape.id)) continue;
      if (ends.some((end) => isIn(end, grow(shape.box, SLACK)))) continue;
      // An arrow that enters a group has to pass its title, and an agent cannot move either.
      const group = groupOf(shape);
      if (group && ends.some((end) => isIn(end, grow(group.box, SLACK)))) continue;
      const inner = core(shape);
      if (path.some((point, i) => i > 0 && crosses([path[i - 1], point], inner))) {
        problems.push({ kind: "crossing", ids: [id, shape.id] });
      }
    }
  }

  return problems;
}

/** The texts of arrows that are over something else. */
function labelProblems(live: El[], among?: ReadonlySet<string>): LayoutProblem[] {
  const flat = live.filter((el) => !num(el.angle));
  const attached = new Set(
    flat
      .filter((el) => el.type === "arrow" && boundTo(el.startBinding) && boundTo(el.endBinding))
      .map((el) => String(el.id)),
  );
  // What was not asked for is only compared with what was, so a large board leaves time for it.
  const listOf = <T extends { ids: string[] }>(all: T[]) => {
    const asked = among ? all.filter(({ ids }) => ids.some((id) => among.has(id))) : all;
    return { all, asked };
  };
  const labels = listOf(
    flat
      .filter((el) => el.type === "text" && attached.has(String(el.containerId)))
      .map((el, i) => {
        const arrow = String(el.containerId);
        return { ids: [arrow, String(el.id)], arrow, i, box: grow(boxOf(el), -2) };
      }),
  );
  const shapes = listOf(
    flat
      .filter((el) => SOLID.has(String(el.type)))
      .map((el) => ({ ids: [String(el.id)], id: String(el.id), el, box: boxOf(el) })),
  );
  const loose = listOf(
    flat
      .filter((el) => el.type === "text" && !el.containerId)
      .map((el) => ({ ids: [String(el.id)], box: boxOf(el) })),
  );
  const lines = listOf(
    flat
      .filter((el) => el.type === "arrow")
      .map((el) => ({ ids: [String(el.id)], path: pathOf(el) })),
  );
  const askedLabels = new Set(labels.asked);

  const problems: LayoutProblem[] = [];
  // Two texts can also be over the line of each other, and that is one problem.
  const told = new Set<string>();
  let steps = 0;
  for (const label of labels.all) {
    const isAsked = askedLabels.has(label);
    const from = <T>({ all, asked }: { all: T[]; asked: T[] }) => (isAsked ? all : asked);
    const found: [string, string][] = [];
    for (const other of from(labels)) {
      if (++steps > MAX_STEPS) return problems;
      if (other === label || !overlaps(label.box, other.box)) continue;
      // The first one is the text to make shorter: the one of the change, or the longest.
      const isFirst =
        isAsked === askedLabels.has(other) ? label.box.width >= other.box.width : isAsked;
      found.push(isFirst ? [label.arrow, other.arrow] : [other.arrow, label.arrow]);
    }
    const covered: Box[] = [];
    for (const shape of from(shapes)) {
      if (++steps > MAX_STEPS) return problems;
      if (!overlaps(label.box, core(shape)) || isMark(shape)) continue;
      steps += shapes.all.length;
      if (shapes.all.some((other) => contains(shape, other))) continue;
      found.push([label.arrow, shape.id]);
      covered.push(shape.box);
    }
    for (const { ids, box } of from(loose)) {
      if (++steps > MAX_STEPS) return problems;
      if (!overlaps(label.box, grow(box, -2))) continue;
      // The text in a box says nothing more than the box.
      if (!covered.some((shape) => holds(shape, box))) found.push([label.arrow, ids[0]]);
    }
    for (const { ids, path } of from(lines)) {
      if ((steps += path.length) > MAX_STEPS) return problems;
      if (ids[0] === label.arrow) continue;
      if (path.some((point, j) => j > 0 && crosses([path[j - 1], point], label.box))) {
        found.push([label.arrow, ids[0]]);
      }
    }
    for (const ids of found) {
      const pair = JSON.stringify([...ids].sort());
      if (told.has(pair)) continue;
      if (problems.length >= MAX_PROBLEMS) return problems;
      told.add(pair);
      problems.push({ kind: "label", ids });
    }
  }
  return problems;
}

function pathOf(arrow: El): Point[] {
  return pointsOf(arrow).map(([x, y]) => [num(arrow.x) + x, num(arrow.y) + y]);
}

/** The part of the box that a shape surely covers: the corners of an ellipse are empty. */
function core({ el, box }: Shape): Box {
  const room = ROOM[String(el.type)] ?? 1;
  const [cx, cy] = centerOf(box);
  const width = Math.max(box.width * room - SLACK * 2, 1);
  const height = Math.max(box.height * room - SLACK * 2, 1);
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** The converter marks a point of a timeline with a dot, and the arrow is meant to go through it. */
function isMark({ box }: Shape): boolean {
  return Math.max(box.width, box.height) < 20;
}

function contains(outer: Shape, inner: Shape): boolean {
  const [a, b] = [outer.box, inner.box];
  return a.width * a.height > b.width * b.height && holds(a, b);
}

function isIn([x, y]: Point, box: Box): boolean {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

function boundTo(binding: unknown): string | undefined {
  const id = (binding as El | null | undefined)?.elementId;
  return typeof id === "string" ? id : undefined;
}
