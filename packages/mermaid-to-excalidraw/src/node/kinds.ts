export const NODE_KINDS = [
  "frontend",
  "backend",
  "database",
  "queue",
  "cache",
  "external",
  "person",
  "decision",
] as const;

export type NodeKind = (typeof NODE_KINDS)[number];

const COLORS: Partial<Record<NodeKind, string>> = {
  frontend: "#d3f9d8",
  backend: "#a5d8ff",
  database: "#ffec99",
  queue: "#eebefa",
  cache: "#ffc9c9",
  external: "#ffd8a8",
};

export function colorOf(kind: NodeKind | undefined): string {
  return (kind && COLORS[kind]) ?? "#ffffff";
}
