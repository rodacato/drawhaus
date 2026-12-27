import type { Files } from "@/lib/board-files";
import { within } from "@/lib/within";
import { mergeElements } from "@/lib/collaboration";

const PREFIX = "drawhaus_unsaved_";
const SIGNED_OUT = "drawhaus_signed_out_";

export type UnsavedWork = { elements: unknown[]; files: Files; savedAt: string };

/** `without-images` means that only the elements fit, and `signed-out` that nothing may stay. */
export type Kept = "kept" | "without-images" | "no-room" | "signed-out";

/** Those of `mine` that a merge would keep over `theirs`. */
export function newerThan(mine: readonly unknown[], theirs: readonly unknown[]): unknown[] {
  const kept = new Set(mergeElements(mine, [...theirs]));
  return mine.filter((el) => kept.has(el));
}

function write(key: string, work: UnsavedWork): Kept {
  if (work.elements.length === 0 && Object.keys(work.files).length === 0) {
    localStorage.removeItem(key);
    return "kept";
  }
  // An image can be larger than all the room there is, and the elements matter more.
  for (const [result, files] of [
    ["kept", work.files],
    ["without-images", {}],
  ] as const) {
    try {
      localStorage.setItem(key, JSON.stringify({ ...work, files }));
      return result;
    } catch {
      /* no room, or storage is blocked */
    }
  }
  return "no-room";
}

/**
 * The elements of one board that this browser has and the server may not, for one person. Each
 * goes away on its own once the server has it, so several tabs can share the copy.
 */
export class UnsavedCopy {
  private static readonly onTheirWay = new Map<string, Promise<unknown>>();
  private readonly key: string;

  constructor(
    private readonly userId: string,
    diagramId: string,
  ) {
    this.key = `${PREFIX}${userId}_${diagramId}`;
  }

  read(): UnsavedWork | null {
    try {
      const work = JSON.parse(localStorage.getItem(this.key) ?? "null") as UnsavedWork | null;
      return Array.isArray(work?.elements) ? { ...work, files: work.files ?? {} } : null;
    } catch {
      return null;
    }
  }

  keep(elements: readonly unknown[], files: Files): Kept {
    if (elements.length === 0 && Object.keys(files).length === 0) return "kept";
    // Another tab can outlive the session, and nothing may stay behind after a sign-out.
    if (isSignedOut(this.userId)) return "signed-out";
    const before = this.read();
    return write(this.key, {
      elements: mergeElements(elements, before?.elements ?? []),
      files: { ...before?.files, ...files },
      savedAt: new Date().toISOString(),
    });
  }

  /**
   * `elements` are safe, or not wanted: what they do not replace stays. The images stay too,
   * because they are sent apart from their elements.
   */
  forget(elements: readonly unknown[]): void {
    const before = this.read();
    if (!before) return;
    const left = newerThan(before.elements, elements);
    if (left.length === before.elements.length) return;
    this.rewrite({ ...before, elements: left });
  }

  /** The server has these images, or they are not wanted. */
  forgetFiles(ids: readonly string[]): void {
    const before = this.read();
    if (!before || !ids.some((id) => id in before.files)) return;
    const left = Object.entries(before.files).filter(([id]) => !ids.includes(id));
    this.rewrite({ ...before, files: Object.fromEntries(left) });
  }

  private rewrite(work: UnsavedWork): void {
    if (write(this.key, work) === "no-room") localStorage.removeItem(this.key);
  }

  /** The last save of a board that is closing, which a board that opens again has to wait for. */
  track(save: Promise<unknown>): void {
    UnsavedCopy.onTheirWay.set(this.key, save);
  }

  async settled(): Promise<void> {
    await within(Promise.resolve(UnsavedCopy.onTheirWay.get(this.key)), undefined);
  }

  static async allSettled(): Promise<void> {
    await Promise.all(UnsavedCopy.onTheirWay.values());
  }
}

function keysOf(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

/** Whether a change of the storage, made by another tab, is the sign-out of `userId`. */
export function isSignOutOf(userId: string, { key, newValue }: StorageEvent): boolean {
  return key === `${SIGNED_OUT}${userId}` && newValue !== null;
}

export function isSignedOut(userId: string): boolean {
  return keysOf(`${SIGNED_OUT}${userId}`).length > 0;
}

export function boardsWithUnsavedWork(userId: string): string[] {
  const prefix = `${PREFIX}${userId}_`;
  return keysOf(prefix).map((key) => key.slice(prefix.length));
}

export function forgetCopies(userId: string): void {
  for (const key of keysOf(`${PREFIX}${userId}_`)) localStorage.removeItem(key);
}

/** After a sign-out the next person at this browser must not find the boards of this one. */
export function forgetPerson(userId: string): void {
  forgetCopies(userId);
  try {
    localStorage.setItem(`${SIGNED_OUT}${userId}`, "1");
  } catch {
    /* storage is blocked, so there is no copy either */
  }
}

export function welcomePerson(userId: string): void {
  for (const key of keysOf(`${SIGNED_OUT}${userId}`)) localStorage.removeItem(key);
}

/** They had whole boards, without whose they were or what was unsaved, so nothing can be offered. */
export function dropOldCopies(): void {
  for (const key of keysOf("drawhaus_scene_")) localStorage.removeItem(key);
  try {
    indexedDB.deleteDatabase("drawhaus_offline");
  } catch {
    /* no IndexedDB here */
  }
}
