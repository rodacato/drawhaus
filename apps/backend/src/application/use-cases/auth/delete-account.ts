import type { UserRepository } from "../../../domain/ports/user-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { Hasher } from "../../../domain/ports/hasher";
import type { AuditLogger } from "../../../domain/ports/audit-logger";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  LastAdminError,
} from "../../../domain/errors";
import { revokeDeletedWithUser } from "../../helpers/revoke-lost-access";

export class DeleteAccountUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: Hasher,
    private readonly audit: AuditLogger,
    private readonly workspaces: WorkspaceRepository,
    private readonly notifier: RealtimeNotifier,
    /** Drops the integration keys that the server keeps in memory. */
    private readonly forgetKeys: () => void,
  ) {}

  async execute(userId: string, password: string | null) {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundError("User");

    if (user.passwordHash) {
      if (!password) {
        this.audit.log({
          actor: userId,
          action: "user.delete_account.denied",
          meta: { reason: "missing_password" },
        });
        // Not UnauthorizedError: its 401 tells the frontend that the session ended.
        throw new ForbiddenError("Password is incorrect");
      }
      const valid = await this.hasher.verify(password, user.passwordHash);
      if (!valid) {
        this.audit.log({
          actor: userId,
          action: "user.delete_account.denied",
          meta: { reason: "wrong_password" },
        });
        throw new ForbiddenError("Password is incorrect");
      }
    }
    // OAuth-only users (no password) can delete without password verification

    const sharedWorkspaces = await this.workspaces.findOwnedSharedWorkspaces(userId);
    if (sharedWorkspaces.length > 0) {
      this.audit.log({
        actor: userId,
        action: "user.delete_account.denied",
        meta: { reason: "owns_shared_workspaces", count: sharedWorkspaces.length },
      });
      throw new ConflictError("Transfer workspace ownership before deleting your account");
    }

    this.audit.log({ actor: userId, action: "user.delete_account" });
    // Sessions go with the user row (ON DELETE CASCADE), so this is when they end.
    const gone = await this.users.delete(userId, { moveContent: true }).catch((error: unknown) => {
      if (error instanceof LastAdminError) {
        this.audit.log({
          actor: userId,
          action: "user.delete_account.denied",
          meta: { reason: "last_admin" },
        });
      }
      throw error;
    });
    this.notifier.accessRevoked({ kind: "user-sessions", userId });
    revokeDeletedWithUser(this.notifier, gone);
    if (gone.emptied) this.forgetKeys();
  }
}
