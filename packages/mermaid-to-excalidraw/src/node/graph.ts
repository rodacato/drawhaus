import { DiagramCodeError, mermaidToElements } from "./convert.js";
import { editElements } from "./edit/index.js";
import { FONT_SIZE, widthOf } from "./edit/size.js";
import { colorOf, type NodeKind } from "./kinds.js";
import type { Note } from "./note.js";
import { drawWithPart, partFrom, sizeWithPart, type Part, type PartInput } from "./part.js";

export interface Graph {
  direction?: "TB" | "LR";
  nodes: ({ id: string; label: string; kind?: NodeKind; group?: string } & PartInput)[];
  edges: { from: string; to: string; label?: string }[];
  notes?: Note[];
}

/** Lays a graph out as a flowchart, so it gets the same shapes, groups and arrows as Mermaid code. */
export async function graphToElements(graph: Graph): Promise<unknown[]> {
  checkNames(graph);
  const parts = partsOf(graph);
  // Mermaid only knows about labels, so a box with a part goes in with a text as large as both.
  const nodes = graph.nodes.map((node) => {
    const part = parts.get(node.id);
    return part ? { ...node, label: fillerFor(sizeWithPart(node.label, part)) } : node;
  });
  const { code, ids } = flowchartOf({ ...graph, nodes });
  // The client did not write this code, so the limit on its length does not apply.
  const elements = rename(await mermaidToElements(code, { maxTextSize: Infinity }), ids);
  const kinds = new Map(graph.nodes.map(({ id, kind }) => [id, kind]));
  const drawn = elements.map((el) => {
    const kind = kinds.get(el.id as string);
    return kind ? { ...el, customData: { kind } } : el;
  });
  const complete = parts.size > 0 ? withParts(drawn, graph, parts) : drawn;
  // Mermaid would bend the arrows around the notes, so they go in once the rest has its place.
  return graph.notes?.length ? editElements(complete, { notes: graph.notes }).elements : complete;
}

function partsOf({ nodes }: Graph): Map<string, Part> {
  const parts = new Map<string, Part>();
  for (const node of nodes) {
    const part = partFrom(node, node.id);
    if (!part) continue;
    if (node.kind === "decision") {
      throw new DiagramCodeError(`"${node.id}" is a decision, which cannot hold a ${part.kind}.`);
    }
    parts.set(node.id, part);
  }
  return parts;
}

/** The converter adds its own padding, and this one leaves it out. */
const FILLER_PADDING = { width: 36, height: 29 };

function fillerFor(size: { width: number; height: number }): string {
  const letters = Math.ceil((size.width - FILLER_PADDING.width) / widthOf("a", FONT_SIZE));
  const lines = Math.ceil((size.height - FILLER_PADDING.height) / (FONT_SIZE * 1.25));
  return ["a".repeat(Math.max(letters, 1)), ...Array(Math.max(lines - 1, 0)).fill("a")].join("\n");
}

function withParts(
  elements: Record<string, unknown>[],
  { nodes }: Graph,
  parts: Map<string, Part>,
) {
  const labels = new Map(nodes.map(({ id, label }) => [id, label]));
  return elements.flatMap((el) => {
    if (el.type === "text" && parts.has(String(el.containerId))) return [];
    const id = String(el.id);
    const part = parts.get(id);
    if (!part) return [el];
    const refs = Array.isArray(el.boundElements) ? el.boundElements : [];
    const shape = { ...el, boundElements: refs.filter((ref) => ref?.type !== "text") };
    const text = labels.get(id);
    const { box, title, under } = drawWithPart(shape, { text }, part, {
      label: `${id}:label`,
      part: `${id}:${part.kind}`,
    });
    return [box, title, under];
  });
}

function checkNames({ nodes, edges, notes = [] }: Graph): void {
  const known = new Set<string>();
  for (const { id } of nodes) {
    if (known.has(id)) throw new DiagramCodeError(`Two nodes have the id "${id}".`);
    known.add(id);
  }
  for (const id of edges.flatMap(({ from, to }) => [from, to])) {
    if (!known.has(id)) throw new DiagramCodeError(`An edge names "${id}", which is not a node.`);
  }
  for (const { id, about } of notes) {
    if (!nodes.some((node) => node.id === about)) {
      throw new DiagramCodeError(`The note "${id}" is about "${about}", which is not a node.`);
    }
    if (known.has(id)) throw new DiagramCodeError(`Two shapes have the id "${id}".`);
    known.add(id);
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
    if (kind) lines.push(`style ${names.get(id)} fill:${colorOf(kind)}`);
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
