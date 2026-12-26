import type { BoardFile } from "../entities/board-file";

export interface BoardFileRepository {
  find(diagramId: string, fileId: string): Promise<BoardFile | null>;
  /** Whether an element that is not deleted shows the file now. */
  isOnBoard(diagramId: string, fileId: string): Promise<boolean>;
  /**
   * False when the board, or its owner in all of theirs, has no room for the file. One that is
   * already there stays as it was.
   */
  add(diagramId: string, file: BoardFile): Promise<boolean>;
  /** Deletes the files that neither the board nor a version of it uses, except the latest ones. */
  removeUnused(diagramId: string): Promise<void>;
  /** Copies the files that the board shows. False when the owner of the copy has no room. */
  copyUsed(fromDiagramId: string, toDiagramId: string): Promise<boolean>;
}
