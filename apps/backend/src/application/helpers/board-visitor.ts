import { isShareLinkExpired } from "../../domain/entities/share-link";
import { ExpiredError, NotFoundError } from "../../domain/errors";
import type { DiagramRepository } from "../../domain/ports/diagram-repository";
import type { ShareRepository } from "../../domain/ports/share-repository";
import { requireAccess } from "./require-access";

/** Who opens a board: an account, or anyone who holds a share link. */
export type BoardVisitor =
  { kind: "user"; userId: string; diagramId: string } | { kind: "guest"; shareToken: string };

export async function requireVisitorAccess(
  repos: { diagrams: DiagramRepository; shares: ShareRepository },
  visitor: BoardVisitor,
): Promise<{ diagramId: string; role: "owner" | "editor" | "viewer" }> {
  if (visitor.kind === "user") {
    const { diagramId, userId } = visitor;
    return {
      diagramId,
      role: requireAccess(await repos.diagrams.findAccessRole(diagramId, userId)),
    };
  }
  const link = await repos.shares.findByToken(visitor.shareToken);
  if (!link) throw new NotFoundError("Share link");
  if (isShareLinkExpired(link)) throw new ExpiredError("Share link");
  return { diagramId: link.diagramId, role: link.role };
}
