import type { UserRepository } from "../../../domain/ports/user-repository";
import type { SessionRepository } from "../../../domain/ports/session-repository";
import type { AuditLogger } from "../../../domain/ports/audit-logger";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import { NotFoundError, InvalidInputError, ForbiddenError } from "../../../domain/errors";
import { revokeDeletedWithUser } from "../../helpers/revoke-lost-access";

export class AdminDeleteUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly audit: AuditLogger,
    private readonly notifier: RealtimeNotifier,
  ) {}

  async execute(targetId: string, adminId: string) {
    const actor = await this.users.findById(adminId);
    if (actor?.role !== "admin") throw new ForbiddenError();

    if (targetId === adminId) {
      throw new InvalidInputError("Cannot delete your own account");
    }

    const user = await this.users.findById(targetId);
    if (!user) throw new NotFoundError("User");

    if (user.role === "admin") {
      throw new InvalidInputError("Cannot delete an admin user");
    }

    this.audit.log({ actor: "admin", action: "admin.delete_user", target: targetId });
    await this.sessions.deleteAllForUser(targetId);
    const gone = await this.users.delete(targetId, { moveContent: true });
    this.notifier.accessRevoked({ kind: "user-sessions", userId: targetId });
    revokeDeletedWithUser(this.notifier, gone);
  }
}
