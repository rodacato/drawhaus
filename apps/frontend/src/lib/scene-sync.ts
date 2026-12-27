import type { ElementDelta, ExcalidrawElement } from "@drawhaus/helpers";

type Versioned = { id?: string; version: number };

/** What a save cleared from the unsaved set, so a failed save can put it back. */
export type SavedMark = { readonly ids: readonly string[]; readonly baseline: number };

/**
 * What this client shares with the room, element by element: the version it last sent or
 * received, and which local edits no save has carried yet. It compares version numbers rather
 * than element objects because Excalidraw mutates elements in place while they are dragged.
 */
export class SceneSync {
  private readonly shared = new Map<string, number>();
  private readonly unsaved = new Set<string>();
  private readonly saving = new Set<SavedMark>();
  // Until the server's scene arrives there is no baseline, so nothing counts as a local edit.
  private ready = false;

  /** The server's scene revision this baseline belongs to; null while unknown (ADR-026). */
  private currentRevision: number | null = null;

  private baseline = 0;

  get sharedCount(): number {
    return this.shared.size;
  }

  get revision(): number | null {
    return this.currentRevision;
  }

  /** The server's full scene becomes the baseline. */
  reset(elements: readonly unknown[], revision: number | null = null): void {
    this.shared.clear();
    this.unsaved.clear();
    this.saving.clear();
    this.ready = true;
    this.currentRevision = revision;
    this.baseline += 1;
    this.markShared(elements);
  }

  /** Whether a scene tagged `revision` replaced the one this baseline belongs to. */
  isReplacedBy(revision: number | null | undefined): boolean {
    return revision != null && this.currentRevision !== null && revision !== this.currentRevision;
  }

  /** A payload tagged with an older revision was computed before a replace applied here. */
  isStale(revision: number | null | undefined): boolean {
    return revision != null && this.currentRevision !== null && revision < this.currentRevision;
  }

  /** Elements the room already has, such as a teammate's change that was just applied. */
  markShared(elements: readonly unknown[]): void {
    for (const el of elements as Versioned[]) {
      if (el.id) this.shared.set(el.id, el.version);
    }
  }

  forget(ids: readonly string[]): void {
    for (const id of ids) {
      this.shared.delete(id);
      this.unsaved.delete(id);
    }
  }

  /** Ids with local edits that the room or the server has not seen yet. */
  editedIds(elements: readonly unknown[]): Set<string> {
    if (!this.ready) return new Set();
    const ids = new Set(this.unsaved);
    for (const el of elements as Versioned[]) {
      if (el.id && this.shared.get(el.id) !== el.version) ids.add(el.id);
    }
    return ids;
  }

  /** Such edits, and those of a save that nobody has confirmed. */
  unconfirmedIds(elements: readonly unknown[]): Set<string> {
    const ids = this.editedIds(elements);
    for (const save of this.saving) save.ids.forEach((id) => ids.add(id));
    return ids;
  }

  /** The elements that carry them. */
  localEdits<T>(elements: readonly T[]): T[] {
    const edited = this.unconfirmedIds(elements);
    return elements.filter((el) => edited.has((el as Versioned).id ?? ""));
  }

  hasChanges(elements: readonly unknown[]): boolean {
    if (!this.ready) return false;
    let known = 0;
    for (const el of elements as Versioned[]) {
      if (!el.id) continue;
      if (this.shared.get(el.id) !== el.version) return true;
      known += 1;
    }
    return known !== this.shared.size;
  }

  /** Local changes since the last call. From now on they count as shared, and wait for a save. */
  takeChanges(elements: readonly unknown[]): ElementDelta {
    if (!this.ready) return { changed: [], removedIds: [] };
    const changed: ExcalidrawElement[] = [];
    const present = new Set<string>();
    for (const el of elements as Versioned[]) {
      if (!el.id) continue;
      present.add(el.id);
      if (this.shared.get(el.id) === el.version) continue;
      changed.push(el as ExcalidrawElement);
      this.shared.set(el.id, el.version);
      this.unsaved.add(el.id);
    }
    const removedIds = [...this.shared.keys()].filter((id) => !present.has(id));
    for (const id of removedIds) {
      this.shared.delete(id);
      this.unsaved.add(id);
    }
    return { changed, removedIds };
  }

  hasUnsaved(): boolean {
    return this.unsaved.size > 0;
  }

  isSaving(): boolean {
    return this.saving.size > 0;
  }

  /** A save with the whole scene is on its way, so it also has the edits of the ones before it. */
  markSaved(): SavedMark {
    const ids = new Set(this.unsaved);
    for (const earlier of this.saving) earlier.ids.forEach((id) => ids.add(id));
    this.unsaved.clear();
    const mark = { ids: [...ids], baseline: this.baseline };
    this.saving.add(mark);
    return mark;
  }

  /** False when the scene of the server came after the save, and so decides what is unsaved. */
  isCurrent(mark: SavedMark): boolean {
    return mark.baseline === this.baseline;
  }

  /** The server has it, or a later save has the same edits. */
  settle(mark: SavedMark): void {
    this.saving.delete(mark);
  }

  /** The save failed: its edits are unsaved again, unless a replace has since reset the baseline. */
  restoreUnsaved(mark: SavedMark): void {
    this.settle(mark);
    if (!this.isCurrent(mark)) return;
    for (const id of mark.ids) this.unsaved.add(id);
  }
}
