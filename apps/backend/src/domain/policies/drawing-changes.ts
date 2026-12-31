type Element = Record<string, unknown> & { id?: string; version?: number };

// The editor writes these in its own way the first time that it opens what an agent drew.
const REWRITTEN = new Set(["startBinding", "endBinding", "boundElements"]);

/**
 * Whether a person changed something between two versions of a drawing. The editor also saves when
 * they only look at it, and the first time it completes the elements that came without a version.
 */
export function isDrawingChanged(before: readonly unknown[], after: readonly unknown[]): boolean {
  const old = new Map((before as Element[]).map((element) => [element.id, element]));
  return (after as Element[]).some((element) => {
    const previous = old.get(element.id);
    if (!previous) return true;
    if (previous.version !== undefined) return previous.version !== element.version;
    return (
      element.isDeleted === true ||
      Object.keys(previous).some(
        (key) =>
          !REWRITTEN.has(key) && JSON.stringify(previous[key]) !== JSON.stringify(element[key]),
      )
    );
  });
}
