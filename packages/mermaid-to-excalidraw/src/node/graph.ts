import { DiagramCodeError, mermaidToElements } from "./convert.js";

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

export interface Graph {
  direction?: "TB" | "LR";
  nodes: { id: string; label: string; kind?: NodeKind; group?: string }[];
  edges: { from: string; to: string; label?: string }[];
}

const COLORS: Partial<Record<NodeKind, string>> = {
  frontend: "#d3f9d8",
  backend: "#a5d8ff",
  database: "#ffec99",
  queue: "#eebefa",
  cache: "#ffc9c9",
  external: "#ffd8a8",
};

/** Lays a graph out as a flowchart, so it gets the same shapes, groups and arrows as Mermaid code. */
export async function graphToElements(graph: Graph): Promise<unknown[]> {
  checkNames(graph);
  const { code, ids } = flowchartOf(graph);
  // The client did not write this code, so the limit on its length does not apply.
  const elements = rename(await mermaidToElements(code, { maxTextSize: Infinity }), ids);
  const kinds = new Map(graph.nodes.map(({ id, kind }) => [id, kind]));
  return elements.map((el) => {
    const kind = kinds.get(el.id as string);
    return kind ? { ...el, customData: { kind } } : el;
  });
}

function checkNames({ nodes, edges }: Graph): void {
  const known = new Set<string>();
  for (const { id } of nodes) {
    if (known.has(id)) throw new DiagramCodeError(`Two nodes have the id "${id}".`);
    known.add(id);
  }
  for (const id of edges.flatMap(({ from, to }) => [from, to])) {
    if (!known.has(id)) throw new DiagramCodeError(`An edge names "${id}", which is not a node.`);
  }
}

/** The names of a client may be words of Mermaid, so the flowchart uses its own. */
export function flowchartOf({ direction = "TB", nodes, edges }: Graph) {
  const ids = new Map<string, string>();
  const names = new Map(nodes.map((node, i) => [node.id, `n${i}`]));
  for (const [id, name] of names) ids.set(name, id);

  const groups = new Map<string, string[]>();
  const loose: string[] = [];
  for (const node of nodes) {
    const line = shapeOf(names.get(node.id)!, node);
    if (!node.group) loose.push(line);
    else groups.set(node.group, [...(groups.get(node.group) ?? []), line]);
  }

  const lines = [`flowchart ${direction}`, ...loose];
  for (const [i, [group, members]] of [...groups].entries()) {
    ids.set(`g${i}`, `group:${group}`);
    lines.push(`subgraph g${i}[${quote(group)}]`, ...members, "end");
  }
  for (const { from, to, label } of edges) {
    const [source, target] = [names.get(from), names.get(to)];
    lines.push(`${source} -->${label ? `|${quote(label)}|` : ""} ${target}`);
    ids.set(`${source}_${target}`, `${from}->${to}`);
  }
  for (const { id, kind } of nodes) {
    const color = kind && COLORS[kind];
    if (color) lines.push(`style ${names.get(id)} fill:${color}`);
  }
  return { code: lines.join("\n"), ids };
}

function shapeOf(name: string, { label, kind }: Graph["nodes"][number]): string {
  const text = quote(label);
  if (kind === "decision") return `${name}{${text}}`;
  if (kind === "person") return `${name}([${text}])`;
  return `${name}[${text}]`;
}

// The converter removes what looks like an icon ("fa:fa-user"), so this character breaks the pattern.
const NOT_AN_ICON = "\uE000";

/** Writes every character that Mermaid or Markdown could read as syntax by its number. */
function quote(text: string): string {
  const escaped = text
    .trim()
    .replace(/(fab?)(?=:)/g, `$1${NOT_AN_ICON}`)
    .split(/\r?\n/)
    .map((line) => line.replace(/[^\p{L}\p{M}\p{N} ,]/gu, (char) => `#${char.codePointAt(0)};`));
  return `"${escaped.join("<br/>")}"`;
}

function clean(el: Record<string, unknown>, key: "text" | "originalText") {
  return typeof el[key] === "string" ? { [key]: el[key].replaceAll(NOT_AN_ICON, "") } : {};
}

function rename(elements: unknown[], ids: Map<string, string>): Record<string, unknown>[] {
  // An id may carry a suffix: the text of a shape, the title of a group or a repeated arrow.
  const renamed = (id: unknown) =>
    String(id).replace(
      /^([ng]\d+(?:_n\d+)?)(?![\w])|^(g\d+)(?=__)/,
      (name) => ids.get(name) ?? name,
    );
  const withId = (ref: unknown, key: "id" | "elementId") => {
    const target = ref as Record<string, unknown> | null | undefined;
    return target ? { ...target, [key]: renamed(target[key]) } : target;
  };

  return elements.map((element) => {
    const el = element as Record<string, unknown>;
    return {
      ...el,
      ...clean(el, "text"),
      ...clean(el, "originalText"),
      id: renamed(el.id),
      ...(el.containerId ? { containerId: renamed(el.containerId) } : {}),
      ...(Array.isArray(el.boundElements) && {
        boundElements: el.boundElements.map((ref) => withId(ref, "id")),
      }),
      ...(el.startBinding ? { startBinding: withId(el.startBinding, "elementId") } : {}),
      ...(el.endBinding ? { endBinding: withId(el.endBinding, "elementId") } : {}),
    };
  });
}
