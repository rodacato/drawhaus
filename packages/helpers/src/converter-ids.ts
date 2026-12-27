/** The longest id that comments and edits accept. */
export const MAX_ID = 200;

/**
 * The converter gives each element an id that says what it is. A board can hold the same diagram
 * twice, so an import puts a prefix of its own before each one. No name in Mermaid starts like it.
 */
const IMPORT = /^~[0-9a-z]{8}\//;

/** The id of an element without the prefix of its import. */
export function converterId(id: unknown): string {
  return String(id).replace(IMPORT, "");
}

/** One copy of a diagram can be over another one, and what is near is still not part of it. */
export function areOfOtherImports(a: unknown, b: unknown): boolean {
  const [one, other] = [a, b].map((id) => IMPORT.exec(String(id))?.[0]);
  return one !== undefined && other !== undefined && one !== other;
}

export function newImportPrefix(): string {
  const random = crypto.getRandomValues(new Uint32Array(2));
  const digits = [...random].map((part) => part.toString(36).padStart(4, "0").slice(-4)).join("");
  return `~${digits}/`;
}
