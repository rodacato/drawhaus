import { partOf } from "@drawhaus/helpers";

type Selectable = { id: string; type?: unknown; isDeleted?: unknown; containerId?: unknown };

/**
 * The element that a comment is about: the only one selected. A box, its label and the detail or
 * the code that an agent wrote in it are one group, so a click selects them all, and the comment is
 * about the box.
 */
export function commentTarget(
  elements: readonly unknown[],
  selected: Record<string, boolean> | undefined,
): string | null {
  const ids = Object.keys(selected ?? {}).filter((id) => selected?.[id]);
  if (ids.length < 2) return ids[0] ?? null;

  const chosen = (elements as Selectable[]).filter((el) => selected?.[el?.id] && !el.isDeleted);
  const [shape, ...others] = chosen.filter((el) => el.type !== "text");
  if (!shape || others.length > 0) return null;
  const isOwn = (el: Selectable) =>
    el === shape || el.containerId === shape.id || partOf(el) !== undefined;
  return chosen.every(isOwn) ? shape.id : null;
}
