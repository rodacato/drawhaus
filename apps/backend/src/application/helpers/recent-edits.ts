import type { SceneEdit } from "../../domain/ports/realtime-notifier";

const MAX_AGE_MS = 30_000;
const MAX_ENTRIES = 50;
const MAX_LENGTH = 200_000;

type Entry = { diagramId: string; edit: SceneEdit; at: number };

/**
 * The writes of the last seconds that changed only a part of a scene. An open board that is some
 * revisions behind applies them over its unsaved work, instead of replacing all that it has.
 *
 * It is only kept in memory: a board that finds no edits here replaces its scene, as it always did.
 */
export class RecentEdits {
  private entries: Entry[] = [];

  /** Called before the write is committed, so whoever reads the new revision finds the edit. */
  record(diagramId: string, edit: SceneEdit): void {
    this.forget(diagramId, edit.baseRevision);
    if (JSON.stringify(edit).length > MAX_LENGTH) return;
    this.entries = [...this.fresh(), { diagramId, edit, at: Date.now() }].slice(-MAX_ENTRIES);
  }

  /** The write did not happen. */
  forget(diagramId: string, baseRevision: number): void {
    this.entries = this.entries.filter(
      (entry) => entry.diagramId !== diagramId || entry.edit.baseRevision !== baseRevision,
    );
  }

  /** The edits that lead to a revision without a gap, oldest first. */
  leadingTo(diagramId: string, revision: number): SceneEdit[] {
    const byBase = new Map(
      this.fresh()
        .filter((entry) => entry.diagramId === diagramId)
        .map(({ edit }) => [edit.baseRevision, edit]),
    );
    const edits: SceneEdit[] = [];
    for (let base = revision - 1; byBase.has(base); base--) edits.unshift(byBase.get(base)!);
    return edits;
  }

  private fresh(): Entry[] {
    return this.entries.filter((entry) => Date.now() - entry.at < MAX_AGE_MS);
  }
}
