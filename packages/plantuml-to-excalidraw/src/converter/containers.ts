import {
  buildArrowPoints,
  type Box,
  type EdgePosition,
  type LayoutEdge,
  type LayoutResult,
} from "@drawhaus/helpers";

interface Child {
  name: string;
  /** Only named in a relation, which says less than a declaration about where it is. */
  implicit?: boolean;
  /** Another place names it before this one. */
  isRepeated?: boolean;
}

/** How a diagram says what is in its containers. */
interface Shape<T> {
  keyOf(container: T): string;
  nestedOf(container: T): T[];
  childrenOf(container: T): Child[];
}

export interface DrawnContainer<T> {
  id: string;
  item: T;
  parent?: DrawnContainer<T>;
  /** What the layout places in it at any depth: elements, and containers that hold nothing. */
  leaves: string[];
}

export interface Containers<T> {
  /** From the outside in. */
  all: DrawnContainer<T>[];
  /** The ones that a relation can end at. A declared element with the same name wins over one. */
  byName: Map<string, DrawnContainer<T>>;
  /** The ones that hold nothing, so the layout has to be told their size. */
  empty: DrawnContainer<T>[];
  /** The container of each element and of each container, for the layout. */
  parents: Map<string, string>;
}

/** There are about 30 pixels between two containers. */
const LOOP_WIDTH = 24;
const LOOP_HEIGHT = 40;
/** Past this number, the arrows go straight. Each edge takes time in the layout. */
const MAX_CONTAINER_EDGES = 200;
const LABEL_CHAR_WIDTH = 11;
const LABEL_HEIGHT = 25;
const MIN_LANE = 24;
const LANE_GAP = 12;
const MAX_FAN = 120;

export function arrangeContainers<T>(
  roots: readonly T[],
  { keyOf, nestedOf, childrenOf }: Shape<T>,
  elements: ReadonlySet<string>,
): Containers<T> {
  const all: DrawnContainer<T>[] = [];
  // No name can have both a quote and a bracket.
  const add = (item: T, parent?: DrawnContainer<T>) => {
    const container = { id: `"]${all.length}`, item, parent, leaves: [] };
    all.push(container);
    for (const nested of nestedOf(item)) add(nested, container);
  };
  for (const root of roots) add(root);

  const parents = new Map<string, string>();
  const put = (id: string, container: DrawnContainer<T>) => {
    parents.set(id, container.id);
    for (let at: DrawnContainer<T> | undefined = container; at; at = at.parent) at.leaves.push(id);
  };
  const placesOf = all.flatMap((container) =>
    childrenOf(container.item).map((child) => ({ child, container })),
  );
  const byTrust = [
    placesOf.filter(({ child }) => !child.implicit && !child.isRepeated),
    placesOf.filter(({ child }) => !child.implicit && child.isRepeated),
    placesOf.filter(({ child }) => child.implicit && !child.isRepeated),
  ];
  for (const { child, container } of byTrust.flat()) {
    if (elements.has(child.name) && !parents.has(child.name)) put(child.name, container);
  }

  const byName = new Map<string, DrawnContainer<T>>();
  for (const container of all) {
    if (container.parent) parents.set(container.id, container.parent.id);
    const name = keyOf(container.item);
    if (!elements.has(name) && !byName.has(name)) byName.set(name, container);
  }
  // From the inside out, because a container that only holds empty ones is not empty.
  const empty = [...all].reverse().filter((container) => {
    const isEmpty = container.leaves.length === 0;
    if (isEmpty && container.parent) put(container.id, container.parent);
    return isEmpty;
  });
  for (const { id, leaves } of empty) leaves.push(id);
  return { all, byName, empty, parents };
}

interface Relation {
  left: string;
  right: string;
  label: string | null;
}

/** The relations that go between the same two places, side by side. */
interface Bundle {
  edge?: LayoutEdge;
  /** What is inside, for arrows between a container and something in it. */
  inner?: string;
  relations: { index: number; isTurned: boolean }[];
}

/**
 * What goes between the same two places shares one edge, with room for all the labels. The layout
 * cannot join a container, so one element in it stands for it.
 */
export function bundleRelations<T>(
  relations: readonly Relation[],
  { byName }: Containers<T>,
): Bundle[] {
  const depths = depthsOf(
    relations.filter(({ left, right }) => !byName.has(left) && !byName.has(right)),
  );
  const depthOf = (name: string) => depths.get(name) ?? 0;
  // The lowest one of what points and the highest one of what it points at keep the two apart.
  const lowest = pickIn(byName, (a, b) => depthOf(a) > depthOf(b));
  const highest = pickIn(byName, (a, b) => depthOf(a) < depthOf(b));
  const holdsIt = (container: string, name: string) =>
    byName.get(container)?.leaves.includes(name) ?? false;
  // The way back stands on the same two elements, so both arrows share an edge.
  const chosen = new Map<string, [string, string]>();
  const standInsOf = (left: string, right: string): [string, string] => {
    const back = chosen.get(JSON.stringify([right, left]));
    if (back) return [back[1], back[0]];
    const picked: [string, string] = [lowest(left), highest(right)];
    chosen.set(JSON.stringify([left, right]), picked);
    return picked;
  };

  const bundles = new Map<string, Bundle>();
  let containerEdges = 0;
  relations.forEach(({ left, right }, index) => {
    const [source, target] = standInsOf(left, right);
    const isNested = left === right || holdsIt(left, target) || holdsIt(right, source);
    const ends = isNested ? [left, right] : [source, target];
    const key = JSON.stringify([isNested, ...[...ends].sort()]);
    const bundle = bundles.get(key) ?? { relations: [] };
    bundles.set(key, bundle);
    const isTurned = bundle.edge ? bundle.edge.source !== source : false;
    bundle.relations.push({ index, isTurned });
    if (isNested && left !== right) bundle.inner = holdsIt(left, target) ? target : source;
    if (left === right && !byName.has(left)) {
      const width = Math.max(bundle.edge?.width ?? 0, loopWidth(relations[index]) * 2);
      bundle.edge = { source, target, id: `rel_${index}`, width, height: LABEL_HEIGHT };
      return;
    }
    if (bundle.edge || isNested) return;
    const joinsContainer = byName.has(left) || byName.has(right);
    if (joinsContainer && ++containerEdges > MAX_CONTAINER_EDGES) return;
    bundle.edge = { source, target, id: `rel_${index}` };
  });
  for (const { edge, relations: together } of bundles.values()) {
    if (!edge || edge.source === edge.target || together.length < 2) continue;
    const widths = together.map(({ index }) => laneWidth(relations[index]));
    edge.width = widths.reduce((sum, width) => sum + width, 0);
    edge.height = LABEL_HEIGHT;
  }
  return [...bundles.values()];
}

function pickIn<T>(
  byName: ReadonlyMap<string, DrawnContainer<T>>,
  isBetter: (a: string, b: string) => boolean,
): (name: string) => string {
  const picked = new Map<string, string>();
  return (name) => {
    const container = byName.get(name);
    if (!container) return name;
    const known = picked.get(name);
    if (known) return known;
    const best = container.leaves.reduce((a, b) => (isBetter(b, a) ? b : a));
    picked.set(name, best);
    return best;
  };
}

/** How many steps are before each element, following the relations. A cycle starts at its first. */
function depthsOf(relations: readonly Relation[]): Map<string, number> {
  const next = new Map<string, string[]>();
  const pending = new Map<string, number>();
  for (const { left, right } of relations) {
    if (left === right) continue;
    next.set(left, [...(next.get(left) ?? []), right]);
    if (!pending.has(left)) pending.set(left, 0);
    pending.set(right, (pending.get(right) ?? 0) + 1);
  }
  const depths = new Map<string, number>();
  const seen = new Set<string>();
  const follow = (start: string) => {
    const ready = [start];
    for (const name of ready) {
      if (seen.has(name)) continue;
      seen.add(name);
      for (const other of next.get(name) ?? []) {
        if (seen.has(other)) continue;
        depths.set(other, Math.max(depths.get(other) ?? 0, (depths.get(name) ?? 0) + 1));
        const left = pending.get(other)! - 1;
        pending.set(other, left);
        if (left === 0) ready.push(other);
      }
    }
  };
  const starts = [...pending.keys()].filter((name) => pending.get(name) === 0);
  for (const name of starts) follow(name);
  // What is left is in a cycle or after one. The ones that something reached go first.
  const rest = [...pending.keys()].filter((name) => !seen.has(name));
  for (const name of rest.filter((one) => depths.has(one))) follow(name);
  for (const name of rest) follow(name);
  return depths;
}

function laneWidth({ label }: Relation): number {
  return Math.max((label?.length ?? 0) * LABEL_CHAR_WIDTH, MIN_LANE) + LANE_GAP;
}

/** How far the arrow goes from the box, so its label is not over it. */
function loopWidth({ label }: Relation): number {
  return Math.max(LOOP_WIDTH, ((label?.length ?? 0) * LABEL_CHAR_WIDTH) / 2 + LANE_GAP * 2);
}

type Point = { x: number; y: number };

/** The points of the arrow of each relation. `boxOf` is what the arrow ends at. */
export function relationPaths<T>(
  relations: readonly Relation[],
  bundles: readonly Bundle[],
  { byName }: Containers<T>,
  layout: LayoutResult,
  boxOf: ReadonlyMap<string, Box>,
): Point[][] {
  const paths: Point[][] = relations.map(() => []);
  const placed = [...layout.nodes.values()];
  // Each arrow of an element to what holds it goes to another border.
  const usedBorders = new Map<string, number[]>();
  for (const { edge, inner, relations: together } of bundles) {
    const route = edge && layout.edges.get(edge.id!);
    const lanes = lanesOf(together, relations, boxOf);
    const [first] = lanes;
    if (!first) continue;
    const { left, right } = relations[first.index];
    const { source, target } = first;
    if (left === right) {
      // The layout leaves the room at one side, and turning it around changes which one.
      const isLeft = route?.points.some(({ x }) => x < source.x - 1) ?? false;
      lanes.forEach((one, lane) => {
        const [wide, narrow] = [loopWidth(relations[one.index]), LOOP_WIDTH].map((width) =>
          loopAt(source, isLeft ? -width : width, lane, lanes.length),
        );
        // The layout has no room for the loop of a container, so a neighbour can be there.
        paths[one.index] = crossingsOf(wide, one, placed) > 0 ? narrow : wide;
      });
    } else if (inner !== undefined) {
      for (const lane of lanes) {
        const used = usedBorders.get(inner) ?? [0, 0, 0, 0];
        usedBorders.set(inner, used);
        paths[lane.index] = nestedPath(lane, relations[lane.index].label, used, placed);
      }
    } else if (lanes.length > 1) {
      const crossed = (option: Point[][], those: Lane[]) =>
        option.reduce((sum, way, i) => sum + crossingsOf(way, those[i], placed), 0);
      const rest = byEnds(lanes).flatMap((those) => {
        const facing = facingPaths(those);
        if (!facing || crossed(facing, those) > 0) return those;
        those.forEach(({ index }, i) => (paths[index] = facing[i]));
        return [];
      });
      const interiors = route ? [[route.labelAt!], route.points.slice(1, -1)] : [[]];
      const options = interiors.map((interior) =>
        rest.map((lane) => lanePath(lane, route, interior)),
      );
      const crossings = options.map((option) => crossed(option, rest));
      const best = options[crossings.indexOf(Math.min(...crossings))];
      rest.forEach(({ index }, i) => (paths[index] = best[i]));
    } else {
      const straight = buildArrowPoints(source, target);
      const ways = [straight, ...cutRoute(route?.points ?? [], source, target)];
      const crossings = ways.map((way) => crossingsOf(way, first, placed));
      paths[first.index] =
        byName.has(left) || byName.has(right)
          ? ways[crossings.indexOf(Math.min(...crossings))]
          : buildArrowPoints(source, target, route?.points);
    }
  }
  return paths;
}

/** One of the arrows of a bundle, at its own distance from the middle of all of them. */
interface Lane {
  index: number;
  isTurned: boolean;
  source: Box;
  target: Box;
  offset: number;
  /** The same distance, from -1 to 1. */
  share: number;
}

function lanesOf(
  together: Bundle["relations"],
  relations: readonly Relation[],
  boxOf: ReadonlyMap<string, Box>,
): Lane[] {
  const widths = together.map(({ index }) => laneWidth(relations[index]));
  const total = widths.reduce((sum, width) => sum + width, 0);
  let start = -total / 2;
  return together.flatMap(({ index, isTurned }, i) => {
    const offset = start + widths[i] / 2;
    start += widths[i];
    const [source, target] = [boxOf.get(relations[index].left), boxOf.get(relations[index].right)];
    if (!source || !target) return [];
    return [{ index, isTurned, source, target, offset, share: offset / (total / 2) }];
  });
}

/** The lanes between the same two boxes, in any direction. */
function byEnds(lanes: readonly Lane[]): Lane[][] {
  const groups: Lane[][] = [];
  for (const lane of lanes) {
    const { source, target } = lane;
    const group = groups.find(([other]) => {
      const ends = [other.source, other.target];
      return ends.includes(source) && ends.includes(target);
    });
    if (group) group.push(lane);
    else groups.push([lane]);
  }
  return groups;
}

/** Straight arrows, one under the other, when the two boxes are beside each other. */
function facingPaths(lanes: readonly Lane[]): Point[][] | undefined {
  const paths = lanes.map(({ source, target }, i) => {
    const isRight = target.x >= source.x + source.width;
    if (!isRight && source.x < target.x + target.width) return undefined;
    const top = Math.max(source.y, target.y);
    const room = Math.min(source.y + source.height, target.y + target.height) - top;
    if (room < lanes.length * LANE_GAP) return undefined;
    const lane = i - (lanes.length - 1) / 2;
    const step = LABEL_HEIGHT + LANE_GAP;
    const y = top + room / 2 + lane * Math.min(room / lanes.length, step);
    const [from, to] = isRight
      ? [source.x + source.width, target.x]
      : [source.x, target.x + target.width];
    // The labels need more room than the ends of the arrows.
    const middle = { x: (from + to) / 2, y: top + room / 2 + lane * step };
    return [{ x: from, y }, middle, { x: to, y }];
  });
  return paths.every((path) => path !== undefined) ? paths : undefined;
}

function lanePath(
  lane: Lane,
  route: EdgePosition | undefined,
  interior: readonly Point[],
): Point[] {
  const { source, target, isTurned, offset, share } = lane;
  const ends = route
    ? [route.points[0], route.points.at(-1)!]
    : [centerOf(source), centerOf(target)];
  const [from, to] = route && isTurned ? [ends[1], ends[0]] : ends;
  const isFlat = !route && Math.abs(from.y - to.y) < Math.abs(from.x - to.x);
  const inside = isTurned ? [...interior].reverse() : interior;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const way = [
    startIn(source, from, isFlat ? 0 : share, isFlat ? share : 0),
    ...(inside.length > 0 ? inside : [middle]).map(({ x, y }) => {
      return isFlat ? { x, y: y + offset } : { x: x + offset, y };
    }),
    startIn(target, to, isFlat ? 0 : share, isFlat ? share : 0),
  ];
  return cutRoute(way, source, target)[0] ?? buildArrowPoints(source, target);
}

/** A point of a box, from -1 at one side of its middle to 1 at the other. */
function startIn(box: Box, { x, y }: Point, atX: number, atY: number): Point {
  const along = (start: number, length: number, near: number, at: number) => {
    const margin = Math.min(12, length / 4);
    const center = Math.min(Math.max(near, start + margin), start + length - margin);
    const room = Math.min(center - start, start + length - center) - margin;
    // Without room around the middle, the arrows take the whole side.
    return room < MIN_LANE && at !== 0
      ? start + length / 2 + at * (length / 2 - margin)
      : center + at * Math.min(room, MAX_FAN);
  };
  return { x: along(box.x, box.width, x, atX), y: along(box.y, box.height, y, atY) };
}

/** An arrow from something to itself, at its right. A negative width puts it at the left. */
function loopAt(box: Box, width: number, lane: number, lanes: number): Point[] {
  const row = box.height / lanes;
  const height = Math.min(LOOP_HEIGHT, row / 2);
  const y = box.y + row * (lane + 0.5) - height / 2;
  // A low box has no room for a label beside each one, so they spread out from it.
  const outY = y + (lane - (lanes - 1) / 2) * Math.max(0, LABEL_HEIGHT + LANE_GAP - row);
  const x = width < 0 ? box.x : box.x + box.width;
  const out = x + width;
  return [
    { x, y },
    { x: out, y: outY },
    { x: out, y: outY + height },
    { x, y: y + height },
  ];
}

/**
 * Between a container and something in it, from the border with the least in the way. `used` has
 * how many arrows of the same element are at each border.
 */
function nestedPath(
  { source, target }: Lane,
  label: string | null,
  used: number[],
  placed: readonly Box[],
): Point[] {
  const isOut = holds(source, target);
  const [outer, inner] = isOut ? [source, target] : [target, source];
  const obstacles = placed.filter((box) => !holds(box, inner) && !holds(inner, box));
  const ways = fromBorders(outer, inner);
  const costs = ways.map((way, i) => {
    const [from, to] = way;
    const isUpright = from.x === to.x;
    const [length, covered] = isUpright
      ? [Math.abs(to.y - from.y), LABEL_HEIGHT]
      : [Math.abs(to.x - from.x), (label?.length ?? 0) * LABEL_CHAR_WIDTH];
    const isHidden = Boolean(label) && length < covered + LANE_GAP;
    const crossed = obstacles.filter((box) => goesThrough(way, box)).length;
    return used[i] * 2 + crossed * 3 + Number(isHidden);
  });
  const best = costs.indexOf(Math.min(...costs));
  // The next ones at the same border go beside the first.
  const isUpright = ways[best][0].x === ways[best][1].x;
  const room = (isUpright ? inner.width : inner.height) / 2;
  const by = Math.min(Math.ceil(used[best] / 2) * LANE_GAP, room) * (used[best] % 2 === 0 ? 1 : -1);
  used[best]++;
  const way = ways[best].map(({ x, y }) => (isUpright ? { x: x + by, y } : { x, y: y + by }));
  return isOut ? way : way.reverse();
}

/** What holds an end, or is in it, is not in the way. */
function crossingsOf(
  way: readonly Point[],
  { source, target }: { source: Box; target: Box },
  placed: readonly Box[],
): number {
  return placed.filter((box) => {
    const isPart = [source, target].some((end) => holds(box, end) || holds(end, box));
    return !isPart && goesThrough(way, box);
  }).length;
}

function centerOf({ x, y, width, height }: Box): Point {
  return { x: x + width / 2, y: y + height / 2 };
}

/** From each border of a container straight to something inside it. The sides have less traffic. */
function fromBorders(outer: Box, inner: Box): Point[][] {
  const { x, y } = centerOf(inner);
  return [
    [
      { x: outer.x, y },
      { x: inner.x, y },
    ],
    [
      { x: outer.x + outer.width, y },
      { x: inner.x + inner.width, y },
    ],
    [
      { x, y: outer.y },
      { x, y: inner.y },
    ],
    [
      { x, y: outer.y + outer.height },
      { x, y: inner.y + inner.height },
    ],
  ];
}

/**
 * The part of a route between the last point in the source and the first one in the target. None
 * when nothing is left.
 */
function cutRoute(route: readonly Point[], source: Box, target: Box): Point[][] {
  if (route.length === 0) return [];
  // The circle of an interface is narrower than the place that its name takes.
  const whole = [
    ...(route.some((point) => isIn(point, source)) ? [] : [centerOf(source)]),
    ...route,
    ...(route.some((point) => isIn(point, target)) ? [] : [centerOf(target)]),
  ];
  const end = whole.findIndex((point) => isIn(point, target));
  const before = whole.slice(0, end + 1);
  let start = before.length - 1;
  while (start > 0 && !isIn(before[start], source)) start--;
  const way = before.slice(start);
  if (way.length < 2) return [];
  if (isIn(way[0], source)) way[0] = borderPoint(way[1], way[0], source);
  if (isIn(way.at(-1)!, target))
    way[way.length - 1] = borderPoint(way.at(-2)!, way.at(-1)!, target);
  return [way];
}

/** Where a line that comes from outside of a box enters it. */
function borderPoint(from: Point, to: Point, box: Box): Point {
  const [enter] = spanIn(from, to, box) ?? [1];
  return { x: from.x + (to.x - from.x) * enter, y: from.y + (to.y - from.y) * enter };
}

function goesThrough(way: readonly Point[], box: Box): boolean {
  return way.some((point, i) => i > 0 && spanIn(way[i - 1], point, box) !== undefined);
}

/** The part of a line that is in a box, from 0 at its start to 1 at its end. */
function spanIn(a: Point, b: Point, box: Box): [number, number] | undefined {
  let [from, to] = [0, 1];
  for (const [start, delta, low, high] of [
    [a.x, b.x - a.x, box.x, box.x + box.width],
    [a.y, b.y - a.y, box.y, box.y + box.height],
  ]) {
    if (delta === 0) {
      if (start <= low || start >= high) return undefined;
      continue;
    }
    const [t1, t2] = [(low - start) / delta, (high - start) / delta];
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  return from < to ? [from, to] : undefined;
}

function isIn({ x, y }: Point, box: Box): boolean {
  return holds(box, { x, y, width: 0, height: 0 });
}

function holds(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}
