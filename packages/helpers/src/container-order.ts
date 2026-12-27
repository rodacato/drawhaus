/** What dagre gives to `customOrder`. A container has no rank of its own. */
export interface ContainedGraph {
  nodes(): string[];
  children(id: string): string[];
  parent(id: string): string | undefined;
  node(id: string): { rank?: number; order?: number; borderType?: string };
}

/**
 * dagre can put A before B in one rank, B before C in another and C before A in a third one. A
 * rank with the three then loses elements, and the layout fails or draws containers on top of each
 * other. This gives the containers one order for all the ranks, only when that happened.
 */
export function orderContainers(
  graph: ContainedGraph,
  order: (graph: ContainedGraph) => void,
): void {
  order(graph);
  const ranks = ranksOf(graph);
  if (isWhole(graph, ranks) && !hasCycle(sequencesOf(graph, ranks))) return;

  const places = placesOf(graph, ranks);
  for (const row of ranks.values()) {
    arrange(graph, row, places).forEach((id, i) => (graph.node(id).order = i));
  }
}

type Ranks = Map<number, string[]>;

function ranksOf(graph: ContainedGraph): Ranks {
  const ranks: Ranks = new Map();
  for (const id of graph.nodes()) {
    const { rank } = graph.node(id);
    if (rank === undefined || graph.children(id).length > 0) continue;
    const row = ranks.get(rank);
    if (row) row.push(id);
    else ranks.set(rank, [id]);
  }
  for (const row of ranks.values()) row.sort((a, b) => orderOf(graph, a) - orderOf(graph, b));
  return ranks;
}

const orderOf = (graph: ContainedGraph, id: string) => graph.node(id).order ?? 0;

function isWhole(graph: ContainedGraph, ranks: Ranks): boolean {
  return [...ranks.values()].every((row) => row.every((id, i) => orderOf(graph, id) === i));
}

/** The containers around an element, from the outer one in. */
function pathOf(graph: ContainedGraph, id: string): string[] {
  const path: string[] = [];
  for (let at = graph.parent(id); at !== undefined; at = graph.parent(at)) path.unshift(at);
  return path;
}

/** Which container goes right after which one, among those that are in the same place. */
function sequencesOf(graph: ContainedGraph, ranks: Ranks): Map<string, Set<string>> {
  const next = new Map<string, Set<string>>();
  for (const row of ranks.values()) {
    const last = new Map<string | undefined, string>();
    for (const id of row) {
      for (const container of pathOf(graph, id)) {
        const parent = graph.parent(container);
        const before = last.get(parent);
        last.set(parent, container);
        if (before === undefined || before === container) continue;
        next.set(before, (next.get(before) ?? new Set()).add(container));
      }
    }
  }
  return next;
}

function hasCycle(next: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  const pending = new Map<string, number>([...next.keys()].map((id) => [id, 0]));
  for (const id of [...next.values()].flatMap((ids) => [...ids])) {
    pending.set(id, (pending.get(id) ?? 0) + 1);
  }
  const ready = [...pending.keys()].filter((id) => pending.get(id) === 0);
  for (const id of ready) {
    for (const other of next.get(id) ?? []) {
      const left = pending.get(other)! - 1;
      pending.set(other, left);
      if (left === 0) ready.push(other);
    }
  }
  return ready.length < pending.size;
}

/** How far to the right each element is in its rank, and each container on average, from 0 to 1. */
function placesOf(graph: ContainedGraph, ranks: Ranks): Map<string, number> {
  const places = new Map<string, number>();
  const sums = new Map<string, { sum: number; count: number }>();
  for (const row of ranks.values()) {
    row.forEach((id, i) => {
      const place = (i + 0.5) / row.length;
      places.set(id, place);
      for (const container of pathOf(graph, id)) {
        const total = sums.get(container) ?? { sum: 0, count: 0 };
        sums.set(container, { sum: total.sum + place, count: total.count + 1 });
      }
    });
  }
  for (const [id, { sum, count }] of sums) places.set(id, sum / count);
  return places;
}

/** The elements of a rank, with those of each container together. */
function arrange(
  graph: ContainedGraph,
  row: readonly string[],
  places: ReadonlyMap<string, number>,
): string[] {
  const keyed = row.map((id) => {
    const { borderType } = graph.node(id);
    const own =
      borderType === "borderLeft" ? -1 : borderType === "borderRight" ? 2 : places.get(id)!;
    const path = pathOf(graph, id);
    const keys = [...path.map((one) => places.get(one)!), own];
    return { id, ids: [...path, id], keys };
  });
  keyed.sort((a, b) => {
    // The first level where they are not together says which one goes first.
    const level = a.ids.findIndex((id, i) => id !== b.ids[i]);
    if (level < 0) return 0;
    return a.keys[level] - b.keys[level] || (a.ids[level] < b.ids[level] ? -1 : 1);
  });
  return keyed.map(({ id }) => id);
}

type EdgeLabel = { x?: number; points?: { x: number; y: number }[] };

/** What takes a place in a rank. The two borders of a container are the same ones in all its ranks. */
interface Item {
  width: number;
  /** What an arrow from the element to itself takes at its right. */
  extra: number;
  separation: number;
  x?: number;
  node?: string;
  border?: { container: string; side: "left" | "right" };
  bend?: { edge: EdgeLabel; index: number; isLabel: boolean };
}

interface RankedNode {
  width: number;
  order?: number;
  dummy?: string;
  borderType?: string;
  labelpos?: string;
  edgeLabel?: EdgeLabel;
  selfEdges?: { label: { width?: number } }[];
}

interface PlacedGraph {
  graph(): { width?: number; nodesep?: number; edgesep?: number; marginx?: number };
  nodes(): string[];
  node(id: string): { x: number; width: number };
  edges(): { v: string; w: string }[];
  edge(edge: { v: string; w: string }): EdgeLabel;
}

/** The elements of each rank from left to right, while dagre still has the bends of the edges. */
export function rowsOf(
  graph: ContainedGraph,
  { nodesep, edgesep }: { nodesep: number; edgesep: number },
): Item[][] {
  const borders = new Map<string, { left: Item; right: Item }>();
  const bends = new Map<EdgeLabel, number>();
  const borderOf = (container: string, side: "left" | "right") => {
    const make = (at: "left" | "right"): Item => {
      return { width: 0, extra: 0, separation: edgesep, border: { container, side: at } };
    };
    const both = borders.get(container) ?? { left: make("left"), right: make("right") };
    borders.set(container, both);
    return both[side];
  };
  const ranks = [...ranksOf(graph)].sort(([a], [b]) => a - b);
  return ranks.map(([, row]) =>
    row.flatMap((id): Item[] => {
      const node = graph.node(id) as RankedNode;
      if (node.borderType) {
        return [borderOf(graph.parent(id)!, node.borderType === "borderLeft" ? "left" : "right")];
      }
      if (!node.dummy) {
        const loops = (node.selfEdges ?? []).map(({ label }) => (label.width ?? 0) + edgesep);
        const extra = loops.reduce((sum, width) => sum + width, 0);
        return [{ width: node.width, extra, separation: nodesep, node: id }];
      }
      if (!node.edgeLabel) return [];
      const index = bends.get(node.edgeLabel) ?? 0;
      bends.set(node.edgeLabel, index + 1);
      const isLabel = node.dummy === "edge-label";
      const width = isLabel && node.labelpos === "c" ? node.width : 0;
      const bend = { edge: node.edgeLabel, index, isLabel };
      return [{ width, extra: 0, separation: edgesep, bend }];
    }),
  );
}

/**
 * dagre can bend the border of a container around what is beside it, but the container is drawn as
 * a rectangle. This moves to the right what would be on the wrong side of a straight border.
 */
export function straightenContainers(graph: PlacedGraph, rows: readonly Item[][]): void {
  const sorted = new Map<EdgeLabel, { x: number; y: number }[]>();
  const bendAt = ({ edge, index }: NonNullable<Item["bend"]>) => {
    // The first and the last points are at the borders of what the edge joins.
    const inner = sorted.get(edge) ?? (edge.points ?? []).slice(1, -1).sort((a, b) => a.y - b.y);
    sorted.set(edge, inner);
    return inner[index];
  };
  const placeOf = ({ node, border, bend }: Item): number => {
    if (node !== undefined) return graph.node(node).x;
    if (bend) return bendAt(bend).x;
    const { x, width } = graph.node(border!.container);
    return border!.side === "left" ? x - width / 2 : x + width / 2;
  };

  const next = new Map<Item, { item: Item; gap: number }[]>();
  const pending = new Map<Item, number>();
  for (const row of rows) {
    row.forEach((item, i) => {
      item.x ??= placeOf(item);
      const before = row[i - 1];
      pending.set(item, (pending.get(item) ?? 0) + (before ? 1 : 0));
      if (!before) return;
      const gap =
        (before.width + item.width + before.separation + item.separation) / 2 + before.extra;
      next.set(before, [...(next.get(before) ?? []), { item, gap }]);
    });
  }
  const ready = [...pending.keys()].filter((item) => pending.get(item) === 0);
  for (const item of ready) {
    for (const { item: after, gap } of next.get(item) ?? []) {
      after.x = Math.max(after.x!, item.x! + gap);
      const left = pending.get(after)! - 1;
      pending.set(after, left);
      if (left === 0) ready.push(after);
    }
  }

  const moved = new Map<string, number>();
  // The graph has its own label for each edge, and shares only the points with this one.
  const movedLabels = new Map<EdgeLabel["points"], number>();
  const borders = new Map<string, { left: number; right: number }>();
  for (const { node, border, bend, x } of pending.keys()) {
    if (node !== undefined) {
      moved.set(node, x! - graph.node(node).x);
      graph.node(node).x = x!;
    } else if (bend) {
      if (bend.isLabel) movedLabels.set(bend.edge.points, x! - bendAt(bend).x);
      bendAt(bend).x = x!;
    } else {
      const both = borders.get(border!.container) ?? { left: 0, right: 0 };
      borders.set(border!.container, { ...both, [border!.side]: x! });
    }
  }
  for (const [container, { left, right }] of borders) {
    Object.assign(graph.node(container), { x: (left + right) / 2, width: right - left });
  }
  for (const edge of graph.edges()) {
    const label = graph.edge(edge);
    if (label.x !== undefined) label.x += movedLabels.get(label.points) ?? 0;
    const [first, last] = [moved.get(edge.v) ?? 0, moved.get(edge.w) ?? 0];
    if (edge.v === edge.w) {
      for (const point of label.points ?? []) point.x += first;
      if (label.x !== undefined) label.x += first;
    } else if (label.points?.length) {
      label.points[0].x += first;
      label.points.at(-1)!.x += last;
    }
  }
  const ends = graph.nodes().map((id) => graph.node(id).x + graph.node(id).width / 2);
  const info = graph.graph();
  info.width = Math.max(info.width ?? 0, Math.max(...ends) + (info.marginx ?? 0));
}
