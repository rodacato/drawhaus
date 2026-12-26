import type { ExcalidrawElementSkeleton, MermaidToExcalidrawResult } from "../types.js";

type Skeleton = ExcalidrawElementSkeleton;

const GENERATED = /^(?:mermaid_\d+_\d+|[\w-]{21})$/;

/**
 * The converter gives some elements a random id, or one with their position in the code. This
 * names them after what they show, so a comment stays on its element after a redraw.
 */
export function withStableIds({ elements, diagramType }: MermaidToExcalidrawResult): Skeleton[] {
  const ownerOf = new Map<string, string>();
  const isGenerated = (el: Skeleton) =>
    !["flowchart", "stateDiagram"].includes(diagramType) &&
    GENERATED.test(el.id ?? "") &&
    el.label?.text !== el.id;

  const nameOf = (el: Skeleton): string => {
    if (diagramType === "erDiagram") {
      const entity = /^(entity-.+)-\d+$/.exec(el.id ?? "");
      if (entity) return entity[1];
    }
    if (diagramType === "stateDiagram" && /^edge\d+$/.test(el.id ?? "")) {
      return `${el.start?.id}_${el.end?.id}`;
    }
    if (el.id && !isGenerated(el)) return el.id;
    const own = [el.type, el.label?.text ?? el.text].filter(Boolean).join(":");
    const owner = el.groupIds?.map((group) => ownerOf.get(group)).find(Boolean);
    return owner ? `${owner}/${own}` : own;
  };

  for (const el of elements) {
    if (!el.id || isGenerated(el)) continue;
    for (const group of el.groupIds ?? []) {
      if (!ownerOf.has(group)) ownerOf.set(group, nameOf(el));
    }
  }

  const renamed = new Map<string, string>();
  const uses = new Map<string, number>();
  const named = elements.map((el) => {
    const name = nameOf(el);
    const use = (uses.get(name) ?? 0) + 1;
    uses.set(name, use);
    const id = use === 1 ? name : `${name}~${use}`;
    if (el.id && !renamed.has(el.id)) renamed.set(el.id, id);
    return { ...el, id };
  });

  const follow = (ref: { id: string }) => ({ ...ref, id: renamed.get(ref.id) ?? ref.id });
  return named.map((el) => ({
    ...el,
    ...(el.start?.id ? { start: follow(el.start) } : {}),
    ...(el.end?.id ? { end: follow(el.end) } : {}),
  }));
}
