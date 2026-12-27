import dagre from "@dagrejs/dagre";
import {
  orderContainers,
  rowsOf,
  straightenContainers,
  type ContainedGraph,
} from "./container-order.js";

export interface LayoutNode {
  id: string;
  width: number;
  height: number;
}

export interface LayoutEdge {
  source: string;
  target: string;
  id?: string;
  /** The room that its labels need in the middle. */
  width?: number;
  height?: number;
}

export interface NodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EdgePosition {
  points: Array<{ x: number; y: number }>;
  /** The middle of the room for the labels, when the edge asked for it. */
  labelAt?: { x: number; y: number };
}

export interface LayoutResult {
  nodes: Map<string, NodePosition>;
  edges: Map<string, EdgePosition>;
}

const EDGE_SPACING = 30;

/** What `customOrder` gets. The types of dagre do not resolve in an ES module, and end up as `any`. */
interface RankedGraph {
  nodes(): string[];
  node(id: string): { rank?: number; order?: number; dummy?: string };
}

/**
 * Of the layouts with the fewest crossings, dagre can take the one that goes from right to left.
 * Turning every rank around crosses the same edges, so this keeps the side that reads as declared.
 */
function declaredOrder(graph: RankedGraph, order: (graph: RankedGraph) => void): void {
  order(graph);
  const ranks = new Map<number, { size: number; declared: number[] }>();
  // `nodes()` keeps the order in which they were declared.
  for (const id of graph.nodes()) {
    const { rank = 0, order: place = 0, dummy } = graph.node(id);
    const row = ranks.get(rank) ?? { size: 0, declared: [] };
    ranks.set(rank, row);
    row.size++;
    // A dummy is a piece of a long edge: it takes a place, but nobody declared it.
    if (!dummy) row.declared.push(place);
  }
  let turned = 0;
  for (const { declared } of ranks.values()) {
    declared.forEach((place, i) => {
      for (const later of declared.slice(i + 1)) turned += place > later ? 1 : -1;
    });
  }
  if (turned <= 0) return;
  for (const id of graph.nodes()) {
    const node = graph.node(id);
    node.order = ranks.get(node.rank ?? 0)!.size - 1 - (node.order ?? 0);
  }
}

interface PlacedGraph {
  graph(): { width?: number };
  nodes(): string[];
  node(id: string): { x: number; y: number };
  edges(): unknown[];
  edge(edge: unknown): { x?: number; points?: { x: number }[] };
}

/** What `declaredOrder` does, for a graph with containers: once everything has its place. */
function mirrorToDeclared(graph: PlacedGraph, nodes: LayoutNode[]): void {
  const placed = nodes.map(({ id }) => graph.node(id));
  let turned = 0;
  placed.forEach((node, i) => {
    for (const later of placed.slice(i + 1)) {
      if (Math.abs(node.y - later.y) < 1) turned += node.x > later.x ? 1 : -1;
    }
  });
  if (turned <= 0) return;
  const width = graph.graph().width ?? 0;
  for (const id of graph.nodes()) graph.node(id).x = width - graph.node(id).x;
  for (const edge of graph.edges()) {
    const label = graph.edge(edge);
    for (const point of label.points ?? []) point.x = width - point.x;
    if (label.x !== undefined) label.x = width - label.x;
  }
}

export function layoutGraph(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  direction: "TB" | "LR" = "TB",
  nodeSpacing = 80,
  rankSpacing = 120,
  /** The container of each node, and of each container. The result places the containers too. */
  parents: ReadonlyMap<string, string> = new Map(),
): LayoutResult {
  const isCompound = parents.size > 0;
  const g = new dagre.graphlib.Graph({ compound: isCompound });
  g.setGraph({
    rankdir: direction,
    nodesep: nodeSpacing,
    ranksep: rankSpacing,
    marginx: 40,
    marginy: 40,
    edgesep: EDGE_SPACING,
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of nodes) {
    g.setNode(node.id, { width: node.width, height: node.height });
  }

  for (const container of new Set(parents.values())) g.setNode(container, {});
  for (const [child, container] of parents) g.setParent(child, container);

  for (const edge of edges) {
    g.setEdge(edge.source, edge.target, {
      id: edge.id,
      minlen: 1,
      weight: 1,
      ...(edge.width && { width: edge.width, height: edge.height ?? 0, labelpos: "c" }),
    });
  }

  // Turning the ranks around would also turn the borders of the containers.
  if (isCompound) {
    let rows: ReturnType<typeof rowsOf> = [];
    dagre.layout(g, {
      customOrder: (graph: ContainedGraph, order: (graph: ContainedGraph) => void) => {
        orderContainers(graph, order);
        rows = rowsOf(graph, { nodesep: nodeSpacing, edgesep: EDGE_SPACING });
      },
    });
    // The borders of a container are only straight lines in this direction.
    if (direction === "TB") straightenContainers(g, rows);
    mirrorToDeclared(g, nodes);
  } else dagre.layout(g, { customOrder: declaredOrder });

  const nodePositions = new Map<string, NodePosition>();
  for (const nodeId of g.nodes()) {
    const pos = g.node(nodeId);
    if (pos) {
      // dagre returns center coordinates; convert to top-left
      nodePositions.set(nodeId, {
        x: pos.x - pos.width / 2,
        y: pos.y - pos.height / 2,
        width: pos.width,
        height: pos.height,
      });
    }
  }

  const edgePositions = new Map<string, EdgePosition>();
  for (const edge of g.edges()) {
    const edgeData = g.edge(edge);
    if (edgeData) {
      const key = edgeData.id ?? `${edge.v}->${edge.w}`;
      edgePositions.set(key, {
        points: edgeData.points ?? [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ],
        ...(edgeData.x !== undefined && { labelAt: { x: edgeData.x, y: edgeData.y } }),
      });
    }
  }

  return { nodes: nodePositions, edges: edgePositions };
}
