import { DiagramCodeError } from "../convert.js";
import { endsOf, isLinear, isShape, quoteId, type Board } from "./board.js";
import {
  boxOf,
  centerOf,
  crosses,
  grow,
  holds,
  num,
  overlaps,
  pointsOf,
  union,
  type Box,
  type El,
  type Point,
} from "./geometry.js";
import { looksLikeTie } from "../note.js";
import { placeIn, reattached, setBox } from "./resize.js";

type Size = { width: number; height: number };
export type Flow = "LR" | "TB";
/** The shape that a new one connects to, and whether the arrow goes to the new one. */
export type Anchor = { el: El; forward: boolean; labelWidth: number };

const MARGIN = 20;
const LINE_MARGIN = 10;
const GAP = 80;
const STEP = 40;
const STEPS_ALONG = 16;
const STEPS_ACROSS = 10;
const SIDE_COST = 3;
const GROUP_PADDING = 24;
const MAX_LEVELS = 50;

/** The direction that most arrows of the board already follow. */
export function flowOf(board: Board): Flow {
  let sideways = 0;
  for (const el of board.all()) {
    if (el.type !== "arrow") continue;
    // A note can be at any side of its shape.
    if (looksLikeTie(el)) continue;
    const points = pointsOf(el);
    const [[x0, y0], [x1, y1]] = [points[0], points[points.length - 1]];
    sideways += Math.abs(x1 - x0) > Math.abs(y1 - y0) ? 1 : -1;
  }
  return sideways > 0 ? "LR" : "TB";
}

/**
 * Finds the closest free place to the anchor, in the direction of the board. Nothing that is
 * already there moves. A group gets larger when the new shape does not fit in it.
 */
export function placeNear(
  board: Board,
  size: Size,
  flow: Flow,
  anchor: Anchor | undefined,
  group: El | undefined,
  crossings: Crossings = () => NOTHING,
): Box {
  if (!group) {
    const spots = anchor ? candidates(size, flow, anchor) : [];
    return bestFree(board, spots, [], MARGIN, crossings)?.box ?? besideAll(board, size, flow);
  }

  const chain = chainOf(board, group);
  const box = boxOf(group);
  const isInside = anchor && holds(box, boxOf(anchor.el));
  const from = isInside ? anchor : childOf(board, group);
  const target = centerOf(anchor ? boxOf(anchor.el) : box);
  const beside = from ? candidates(size, flow, from) : [];
  let best: Found | undefined;
  for (const [spots, margin] of [
    [() => beside, MARGIN],
    [() => spotsIn(box, size, target), MARGIN * 2],
    [() => spotsIn(box, size, target), MARGIN],
  ] as const) {
    const found = bestFree(board, spots(), chain, margin, crossings);
    if (found && (!best || found.shapes < best.shapes)) best = found;
    if (best?.shapes === 0 || found?.isLast) break;
  }
  if (best) return best.box;
  throw new DiagramCodeError(
    `There is no room for another shape in ${quoteId(group.id)}. Add it without a group.`,
  );
}

/**
 * Whether a shape can take this box without covering something that it does not cover now. The
 * texts of its arrows can move along with it, when there is room for them where they go.
 */
export function fits(
  board: Board,
  el: El,
  box: Box,
  own: ReadonlySet<string> = new Set(),
): boolean {
  const id = String(el.id);
  const moved = textsMovedBy(board, el, box);
  if (!moved) return false;
  const moving = new Set([...own, ...moved.map(({ text }) => String(text.id))]);
  if (!freeSpace(board, chainOf(board, el).slice(1), box, 0, el, moving)(box)) return false;
  return moved.every(({ text, to }, i) => {
    if (overlaps(to, box) || moved.some((other, j) => j > i && overlaps(to, other.to)))
      return false;
    return !board.all().some((other) => {
      if (isLinear(other) || other.id === id || moving.has(String(other.id))) return false;
      const isOver = (at: Box) => overlaps(grow(at, -2), boxOf(other));
      return isOver(to) && !isOver(boxOf(text));
    });
  });
}

/** Where the texts of its arrows go when a shape takes a box. Nothing when an arrow has no place left. */
function textsMovedBy(board: Board, el: El, box: Box): { text: El; to: Box }[] | undefined {
  const moved: { text: El; to: Box }[] = [];
  for (const arrow of board.all()) {
    if (!isLinear(arrow) || !endsOf(arrow).includes(el.id)) continue;
    const result = reattached(board, arrow, String(el.id), boxOf(el), box);
    if (result === "covered") return undefined;
    if (result?.isLoop && coversAny(board, el, arrow, result.points)) return undefined;
    for (const { text, dx, dy } of result?.texts ?? []) {
      const { x, y, width, height } = boxOf(text);
      moved.push({ text, to: { x: x + dx, y: y + dy, width, height } });
    }
  }
  return moved;
}

/** Whether a loop that moves goes through a shape that it did not go through. */
function coversAny(board: Board, el: El, arrow: El, points: Point[]): boolean {
  const [now, before] = [
    points.slice(1).map((point, i): [Point, Point] => [points[i], point]),
    segmentsOf(arrow),
  ];
  return board.all().some((other) => {
    if (!isShape(other) || other.id === el.id) return false;
    const goesThrough = (lines: [Point, Point][]) =>
      lines.some((line) => crosses(line, boxOf(other)));
    return goesThrough(now) && !goesThrough(before);
  });
}

/** The first box that a shape can take, and rather one that no arrow of others goes through. */
export function firstFit<T extends { box: Box }>(
  board: Board,
  el: El,
  options: T[],
): T | undefined {
  const possible = options.filter(({ box }) => fits(board, el, box));
  const current = boxOf(el);
  const linesBut = (isOwn: (other: El) => boolean) =>
    board.all().flatMap((other) => (isLinear(other) && !isOwn(other) ? segmentsOf(other) : []));
  const lines = linesBut((other) => endsOf(other).includes(el.id));
  const isClear = ({ box }: T) =>
    !lines.some((line) => crosses(line, box) && !crosses(line, current)) &&
    (textsMovedBy(board, el, box) ?? []).every(({ text, to }) => {
      const others = linesBut((other) => other.id === text.containerId);
      return !others.some((line) => crosses(line, to) && !crosses(line, boxOf(text)));
    });
  return possible.find(isClear) ?? possible[0];
}

/** Makes these groups, from the closest one out, large enough for what was put in them. */
export function growGroups(board: Board, groups: El[], added: Box): void {
  let inner = added;
  for (const { id } of groups) {
    const box = boxOf(board.get(String(id)));
    if (holds(box, inner)) return;
    inner = union(box, grow(inner, GROUP_PADDING));
    setBox(board, String(id), inner);
  }
}

/** A group and the boxes around it. */
export function chainOf(board: Board, group: El): El[] {
  const chain = [group, ...board.around(group)];
  if (chain.length <= MAX_LEVELS) return chain;
  throw new DiagramCodeError(`${quoteId(group.id)} is inside too many boxes to change it.`);
}

function childOf(board: Board, group: El): Anchor | undefined {
  const child = board.inside(group).filter(isShape).at(-1);
  return child && { el: child, forward: true, labelWidth: 0 };
}

/**
 * What the arrows of a new shape go through when it takes a box, and how much longer the way
 * between the shapes that it connects gets.
 */
export type Crossings = (box: Box) => { shapes: number; lines: number; detour: number } | undefined;
/** The last one is what there was when the time to compare ended. */
type Found = { box: Box; shapes: number; isLast?: boolean };

const NOTHING = { shapes: 0, lines: 0, detour: 0 };
/** How many steps further a shape goes so that its arrows do not cross another one. */
const LINE_COST = 4;

/**
 * The best of the free places: one where the arrows go through no shape, and then the closest one,
 * with the arrows that they cross and the detour as some more distance. The spots come with the closest first.
 */
function bestFree(
  board: Board,
  spots: Spot[],
  chain: El[],
  margin: number,
  crossings: Crossings,
): Found | undefined {
  if (spots.length === 0) return undefined;
  const area = grow(spots.map(({ box }) => box).reduce(union), margin);
  const isFree = freeSpace(board, chain, area, margin);
  let best: (Found & { cost: number }) | undefined;
  for (const { box, cost } of spots) {
    if (best?.shapes === 0 && cost >= best.cost) break;
    if (!isFree(box)) continue;
    const crossed = crossings(box);
    if (!crossed) return { ...(best ?? { box, shapes: Infinity }), isLast: true };
    const { shapes, lines, detour } = crossed;
    const total = cost + lines * LINE_COST + detour / STEP;
    if (!best || shapes < best.shapes || (shapes === best.shapes && total < best.cost)) {
      best = { box, shapes, cost: total };
    }
  }
  return best;
}

/** Places in a group and at its sides. The ones that make it grow less go first. */
function spotsIn(group: Box, size: Size, [tx, ty]: Point): Spot[] {
  const along = (start: number, length: number, own: number) => {
    const step = Math.max(STEP, (length + own * 2) / 30);
    const places: number[] = [];
    const last = start + length + GAP;
    for (let at = start + GROUP_PADDING; at <= last; at += step) places.push(at);
    for (let at = start + GROUP_PADDING - step; at >= start - own - GAP; at -= step)
      places.push(at);
    return places;
  };
  const ys = along(group.y, group.height, size.height);
  return along(group.x, group.width, size.width)
    .flatMap((x) => ys.map((y) => ({ ...size, x, y })))
    .map((box) => {
      const grown = union(group, grow(box, GROUP_PADDING));
      const growth = grown.width - group.width + grown.height - group.height;
      const [cx, cy] = centerOf(box);
      return { box, cost: (growth * 4 + Math.hypot(cx - tx, cy - ty)) / STEP };
    })
    .sort((a, b) => a.cost - b.cost);
}

type Spot = { box: Box; cost: number };

/** Ahead of the anchor first, and at its sides when there is no room. */
function candidates(size: Size, flow: Flow, anchor: Anchor): Spot[] {
  const across: Flow = flow === "LR" ? "TB" : "LR";
  return [
    ...spotsAt(size, flow, anchor, 0),
    ...spotsAt(size, across, { ...anchor, forward: true }, SIDE_COST),
    ...spotsAt(size, across, { ...anchor, forward: false }, SIDE_COST),
  ].sort((a, b) => a.cost - b.cost);
}

function spotsAt(
  size: Size,
  flow: Flow,
  { el, forward, labelWidth }: Anchor,
  extraCost: number,
): Spot[] {
  const box = boxOf(el);
  const [cx, cy] = centerOf(box);
  const gap = flow === "LR" ? Math.max(GAP, labelWidth + 60) : GAP;
  const spots: Spot[] = [];
  for (let i = 0; i < STEPS_ALONG; i++) {
    for (let j = -STEPS_ACROSS; j <= STEPS_ACROSS; j++) {
      const [along, across] = [gap + i * STEP, j * STEP];
      const corner =
        flow === "LR"
          ? {
              x: forward ? box.x + box.width + along : box.x - along - size.width,
              y: cy - size.height / 2 + across,
            }
          : {
              x: cx - size.width / 2 + across,
              y: forward ? box.y + box.height + along : box.y - along - size.height,
            };
      spots.push({ box: { ...corner, ...size }, cost: i + Math.abs(j) + extraCost });
    }
  }
  return spots;
}

/**
 * Tells whether a box covers nothing. `area` holds every place that will be asked for, so what is
 * far from it is not compared. For a shape that is already there, what it touches does not count.
 */
function freeSpace(
  board: Board,
  chain: El[],
  area: Box,
  margin: number,
  own?: El,
  moving: ReadonlySet<string> = new Set(),
): (box: Box) => boolean {
  const name = !own && chain[0] ? board.textIn(String(chain[0].id)) : undefined;
  const leaves = name && isInMiddle(name) ? name.id : undefined;
  const ignored = new Set<unknown>([...chain.map((el) => el.id), own?.id, leaves, ...moving]);
  const current = own && boxOf(own);
  const boxes: Box[] = [];
  const segments: [Point, Point][] = [];
  for (const el of board.all()) {
    if (ignored.has(el.id)) continue;
    if (!isLinear(el)) boxes.push(boxOf(el));
    else if (!own) segments.push(...segmentsOf(el));
  }
  // A group that grows must not cover more of what is outside of it.
  const levels = chain.map((el, i) => {
    const box = boxOf(el);
    const outside = boxes.filter((other) => !overlaps(box, other));
    const title = own ? undefined : titleIn(board, el, i === 0);
    // A title that the group inside covers already is not worse for it.
    const isCovered = title && i > 0 && overlaps(title(box), boxOf(chain[i - 1]));
    return { box, outside, title: isCovered ? undefined : title };
  });

  const close = boxes.filter((box) => overlaps(area, box) && !(current && overlaps(current, box)));
  const closeSegments = segments.filter((segment) => crosses(segment, area));
  return (spot) => {
    board.checkTime();
    const near = grow(spot, margin);
    if (close.some((box) => overlaps(near, box))) return false;
    if (closeSegments.some((segment) => crosses(segment, grow(spot, LINE_MARGIN)))) return false;
    let inner = spot;
    for (const { box, outside, title } of levels) {
      const isHeld = holds(box, inner);
      const grown = isHeld ? box : union(box, grow(inner, GROUP_PADDING));
      // The title stays at the top and in the middle, so it moves when the group grows.
      if (title && overlaps(title(grown), inner)) return false;
      if (isHeld) return true;
      if (outside.some((other) => overlaps(grown, other))) return false;
      inner = grown;
    }
    return true;
  };
}

/** Where `setBox` leaves the title of a group when a new shape gives the group another box. */
function titleIn(board: Board, group: El, isClosest: boolean): ((box: Box) => Box) | undefined {
  const now = boxOf(group);
  const apart = board.titleOf(String(group.id));
  if (apart) {
    const title = boxOf(apart);
    const right = title.x - now.x - now.width / 2;
    return (box) => ({ ...title, x: box.x + box.width / 2 + right, y: box.y + title.y - now.y });
  }
  const text = board.textIn(String(group.id));
  if (!text) return undefined;
  const goesUp = isClosest && isInMiddle(text);
  const written = goesUp ? { ...text, verticalAlign: "top" } : text;
  return (box) => ({ ...boxOf(text), ...placeIn({ ...group, ...box }, written) });
}

/** A text in the middle of a group goes to the top when the group gets a shape. */
export const isInMiddle = (text: El) => !["top", "bottom"].includes(String(text.verticalAlign));

export function segmentsOf(el: El): [Point, Point][] {
  const [x, y] = [num(el.x), num(el.y)];
  const points = pointsOf(el).map(([px, py]): Point => [x + px, y + py]);
  return points.slice(1).map((point, i) => [points[i], point]);
}

function besideAll(board: Board, size: Size, flow: Flow): Box {
  const boxes = board.all().flatMap((el) => {
    if (!isLinear(el)) return [boxOf(el)];
    return segmentsOf(el).map(([a, b]) => {
      return union(
        { x: a[0], y: a[1], width: 0, height: 0 },
        { x: b[0], y: b[1], width: 0, height: 0 },
      );
    });
  });
  if (boxes.length === 0) return { x: 0, y: 0, ...size };
  const all = boxes.reduce(union);
  return flow === "LR"
    ? { ...size, x: all.x, y: all.y + all.height + GAP }
    : { ...size, x: all.x + all.width + GAP, y: all.y };
}
