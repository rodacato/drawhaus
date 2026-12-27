import { MAX_ID, newImportPrefix } from "@drawhaus/helpers";
import type { ExcalidrawElementSkeleton, MermaidToExcalidrawResult } from "./types.js";

type Skeleton = ExcalidrawElementSkeleton;

/** Leaves room for the hash, the side of a participant and what the editor adds for a label. */
const SHORT_STEM = 120;

/** How much longer a figure at the bottom of a participant is than one at its top. */
const LONGEST_SIDE = 10;

const GENERATED = /^(?:mermaid_\d+_\d+|[\w-]{21})$/;

/**
 * The converter gives some elements a random id, or one with their position in the code. This
 * names them after what they show, so a comment stays on its element after a redraw.
 */
export function withStableIds(
  { elements, diagramType }: MermaidToExcalidrawResult,
  maxLength = MAX_ID,
): Skeleton[] {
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
  const names = elements.map((el) => {
    const name = nameOf(el);
    const use = (uses.get(name) ?? 0) + 1;
    uses.set(name, use);
    return use === 1 ? name : `${name}~${use}`;
  });
  const short = shortened(names, maxLength);
  const named = elements.map((el, i) => {
    const id = short[i];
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

/**
 * Comments and edits refuse a longer id. The start says what the element is, and the end which
 * figure of a participant it is, so what goes is the middle.
 */
function shortened(ids: string[], maxLength: number): string[] {
  const parts = ids.map((id) => {
    const [, stem, side] = /^(.*?)((?:-(?:top|bottom)(?:-\d+)*)?)$/s.exec(id)!;
    return { stem, side };
  });
  // The figures of a participant go together because they share the stem: all change, or none.
  const shortest = new Map<string, number>();
  ids.forEach((id, i) => {
    const { stem } = parts[i];
    shortest.set(stem, Math.min(shortest.get(stem) ?? Infinity, id.length));
  });
  return ids.map((id, i) => {
    const { stem, side } = parts[i];
    if (shortest.get(stem)! <= maxLength) return id;
    const start = stem.slice(0, SHORT_STEM).replace(/[\uD800-\uDBFF]$/, "");
    return `${start}~${hashOf(stem)}${side}`;
  });
}

/** 53 bits (cyrb53), enough to tell apart the ids of a board. */
function hashOf(text: string): string {
  let [high, low] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909);
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909);
  return (4294967296 * (2097151 & low) + (high >>> 0)).toString(36);
}

/** The same names for a board that can already have this diagram: each import has its own prefix. */
export function withImportIds(result: MermaidToExcalidrawResult): Skeleton[] {
  const prefix = newImportPrefix();
  const follow = (ref: { id: string }) => ({ ...ref, id: `${prefix}${ref.id}` });
  return withStableIds(result, MAX_ID - prefix.length - LONGEST_SIDE).map((el) => ({
    ...el,
    id: `${prefix}${el.id}`,
    ...(el.groupIds ? { groupIds: el.groupIds.map((group) => `${prefix}${group}`) } : {}),
    ...(el.start?.id ? { start: follow(el.start) } : {}),
    ...(el.end?.id ? { end: follow(el.end) } : {}),
  }));
}
