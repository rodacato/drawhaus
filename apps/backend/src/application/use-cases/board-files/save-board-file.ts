import type { BoardFile } from "../../../domain/entities/board-file";
import { InvalidInputError } from "../../../domain/errors";
import type { BoardFileRepository } from "../../../domain/ports/board-file-repository";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { ShareRepository } from "../../../domain/ports/share-repository";
import { requireVisitorAccess, type BoardVisitor } from "../../helpers/board-visitor";
import { requireEditAccess } from "../../helpers/require-access";

export class SaveBoardFileUseCase {
  constructor(
    private readonly files: BoardFileRepository,
    private readonly diagrams: DiagramRepository,
    private readonly shares: ShareRepository,
  ) {}

  /** Also asked before the image is read, so nobody makes the server hold what it will refuse. */
  async requireEditor(visitor: BoardVisitor): Promise<string> {
    const { diagramId, role } = await requireVisitorAccess(
      { diagrams: this.diagrams, shares: this.shares },
      visitor,
    );
    requireEditAccess(role);
    return diagramId;
  }

  async execute(visitor: BoardVisitor, file: BoardFile): Promise<void> {
    const diagramId = await this.requireEditor(visitor);
    if (await this.files.add(diagramId, file)) return;
    await this.files.removeUnused(diagramId);
    if (!(await this.files.add(diagramId, file))) {
      throw new InvalidInputError("There is no room for more images");
    }
  }
}
