import type { BoardFile } from "../../../domain/entities/board-file";
import { NotFoundError } from "../../../domain/errors";
import type { BoardFileRepository } from "../../../domain/ports/board-file-repository";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { ShareRepository } from "../../../domain/ports/share-repository";
import { requireVisitorAccess, type BoardVisitor } from "../../helpers/board-visitor";

export class GetBoardFileUseCase {
  constructor(
    private readonly files: BoardFileRepository,
    private readonly diagrams: DiagramRepository,
    private readonly shares: ShareRepository,
  ) {}

  async execute(visitor: BoardVisitor, fileId: string): Promise<BoardFile> {
    const { diagramId } = await requireVisitorAccess(
      { diagrams: this.diagrams, shares: this.shares },
      visitor,
    );
    const file = await this.files.find(diagramId, fileId);
    // A guest sees the board and not its history, so not an image that was taken off it.
    const visible = visitor.kind === "user" || (await this.files.isOnBoard(diagramId, fileId));
    if (!file || !visible) throw new NotFoundError("File");
    return file;
  }
}
