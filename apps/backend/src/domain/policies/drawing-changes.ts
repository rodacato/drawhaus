type Element = { id?: string; version?: number; index?: unknown };

/** The version that the editor gives to an element when it opens it: one more if it has no index. */
function versionOnceOpened({ version, index }: Element): number {
  return (version || 1) + (index ? 0 : 1);
}

/**
 * Whether a person changed something between two versions of a drawing. The editor also saves when
 * they only look at it, and rewrites what an agent drew. Only a change of a person raises the
 * version of an element above the one that it gets when it is opened.
 */
export function isDrawingChanged(before: readonly unknown[], after: readonly unknown[]): boolean {
  const old = new Map((before as Element[]).map((element) => [element.id, element]));
  return (after as Element[]).some((element) => {
    const previous = old.get(element.id);
    if (!previous) return true;
    // A merge keeps the stored element itself when the save has nothing newer.
    if (previous === element) return false;
    return element.version !== versionOnceOpened(previous);
  });
}
