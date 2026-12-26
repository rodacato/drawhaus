import { MAX_BOARD_FILES_BYTES, type BoardFile } from "../../domain/entities/board-file";
import type { BoardFileRepository } from "../../domain/ports/board-file-repository";

export class InMemoryBoardFileRepository implements BoardFileRepository {
  readonly store = new Map<string, Map<string, BoardFile>>();
  /** Ids that no element of any board shows. */
  readonly unused = new Set<string>();
  ownerIsFull = false;

  private of(diagramId: string): Map<string, BoardFile> {
    if (!this.store.has(diagramId)) this.store.set(diagramId, new Map());
    return this.store.get(diagramId)!;
  }

  async find(diagramId: string, fileId: string): Promise<BoardFile | null> {
    return this.of(diagramId).get(fileId) ?? null;
  }

  async isOnBoard(diagramId: string, fileId: string): Promise<boolean> {
    return this.of(diagramId).has(fileId) && !this.unused.has(fileId);
  }

  async add(diagramId: string, file: BoardFile): Promise<boolean> {
    const files = this.of(diagramId);
    if (files.has(file.id)) return true;
    const total = [...files.values()].reduce((sum, { data }) => sum + data.byteLength, 0);
    if (this.ownerIsFull || total + file.data.byteLength > MAX_BOARD_FILES_BYTES) return false;
    files.set(file.id, file);
    return true;
  }

  async removeUnused(diagramId: string): Promise<void> {
    for (const id of this.unused) this.of(diagramId).delete(id);
  }

  async copyUsed(fromDiagramId: string, toDiagramId: string): Promise<boolean> {
    if (this.ownerIsFull) return false;
    for (const file of this.of(fromDiagramId).values()) {
      if (!this.unused.has(file.id)) this.of(toDiagramId).set(file.id, file);
    }
    return true;
  }
}
