import dagre from "@dagrejs/dagre";

export interface LayoutNode {
  id: string;
  width: number;
  height: number;
}

export interface LayoutEdge {
  source: string;
  target: string;
  id?: string;
}

export interface NodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EdgePosition {
  points: Array<{ x: number; y: number }>;
}

export interface LayoutResult {
  nodes: Map<string, NodePosition>;
  edges: Map<string, EdgePosition>;
}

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

export function layoutGraph(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  direction: "TB" | "LR" = "TB",
  nodeSpacing = 80,
  rankSpacing = 120,
): LayoutResult {
  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: direction,
    nodesep: nodeSpacing,
    ranksep: rankSpacing,
    marginx: 40,
    marginy: 40,
    edgesep: 30,
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of nodes) {
    g.setNode(node.id, { width: node.width, height: node.height });
  }

  for (const edge of edges) {
    g.setEdge(edge.source, edge.target, {
      id: edge.id,
      minlen: 1,
      weight: 1,
    });
  }

  dagre.layout(g, { customOrder: declaredOrder });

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
      });
    }
  }

  return { nodes: nodePositions, edges: edgePositions };
}
