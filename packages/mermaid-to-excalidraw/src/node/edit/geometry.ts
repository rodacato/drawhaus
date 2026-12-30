export type El = Record<string, unknown>;
export type Box = { x: number; y: number; width: number; height: number };
export type Point = [number, number];

export function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function boxOf(el: El): Box {
  const [width, height] = [num(el.width), num(el.height)];
  return {
    x: num(el.x) + Math.min(width, 0),
    y: num(el.y) + Math.min(height, 0),
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

export function pointsOf(el: El): Point[] {
  const points = Array.isArray(el.points) ? (el.points as unknown[]).filter(Array.isArray) : [];
  if (points.length < 2) {
    return [
      [0, 0],
      [num(el.width), num(el.height)],
    ];
  }
  return points.map(([x, y]) => [num(x), num(y)]);
}

export function centerOf({ x, y, width, height }: Box): Point {
  return [x + width / 2, y + height / 2];
}

export function distance([ax, ay]: Point, [bx, by]: Point): number {
  return Math.hypot(bx - ax, by - ay);
}

export function grow({ x, y, width, height }: Box, by: number): Box {
  return { x: x - by, y: y - by, width: width + by * 2, height: height + by * 2 };
}

export function union(a: Box, b: Box): Box {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** With some slack, because a hand-made box is rarely exact. */
export function holds(outer: Box, inner: Box): boolean {
  const { x, y, width, height } = grow(outer, 4);
  return (
    inner.x >= x &&
    inner.y >= y &&
    inner.x + inner.width <= x + width &&
    inner.y + inner.height <= y + height
  );
}

/** The middle of an arrow, which is where its text goes. */
export function middleOf(points: Point[]): Point {
  const after = points[Math.floor(points.length / 2)];
  const before = points[Math.floor((points.length - 1) / 2)];
  return [(before[0] + after[0]) / 2, (before[1] + after[1]) / 2];
}

/** The first point of a line that is inside a box, or nothing when it starts there. */
export function entryPoint([a, b]: [Point, Point], box: Box): Point | undefined {
  const span = clip([a, b], box);
  if (!span || span[0] === 0) return undefined;
  return [a[0] + (b[0] - a[0]) * span[0], a[1] + (b[1] - a[1]) * span[0]];
}

export function crosses(line: [Point, Point], box: Box): boolean {
  return clip(line, box) !== undefined;
}

/** Whether two lines cross. */
export function meets([a, b]: [Point, Point], [c, d]: [Point, Point]): boolean {
  const side = (p: Point, q: Point, r: Point) =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** The part of a line that is inside a box, from 0 at its start to 1 at its end. */
function clip([a, b]: [Point, Point], box: Box): [number, number] | undefined {
  let [from, to] = [0, 1];
  for (const [start, delta, low, high] of [
    [a[0], b[0] - a[0], box.x, box.x + box.width],
    [a[1], b[1] - a[1], box.y, box.y + box.height],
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

/** Where a line from the center of a shape to `target` leaves the shape, plus a small gap. */
export function borderPoint(el: El, target: Point, gap = 4): Point {
  const box = boxOf(el);
  const [cx, cy] = centerOf(box);
  const [dx, dy] = [target[0] - cx, target[1] - cy];
  const length = Math.hypot(dx, dy);
  if (length === 0) return [cx, cy + box.height / 2 + gap];

  const [u, v] = [Math.abs(dx) / (box.width / 2 || 1), Math.abs(dy) / (box.height / 2 || 1)];
  let scale = 1 / Math.max(u, v);
  if (el.type === "ellipse") scale = 1 / Math.hypot(u, v);
  if (el.type === "diamond") scale = 1 / (u + v);
  const out = scale + gap / length;
  return [cx + dx * out, cy + dy * out];
}
