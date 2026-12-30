import type { UserRepository } from "../../../domain/ports/user-repository";
import type { SessionRepository } from "../../../domain/ports/session-repository";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import type { PasswordResetRepository } from "../../../domain/ports/password-reset-repository";
import type { Hasher } from "../../../domain/ports/hasher";
import { ForbiddenError, NotFoundError } from "../../../domain/errors";

export class ChangePasswordUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: Hasher,
    private readonly sessions: SessionRepository,
    private readonly notifier: RealtimeNotifier,
    private readonly resetTokens: PasswordResetRepository,
  ) {}

  async execute(
    userId: string,
    input: { currentPassword?: string; newPassword: string },
    currentSessionToken: string | null = null,
  ) {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundError("User");

    // If user has a password, verify current password
    if (user.passwordHash) {
      const valid =
        !!input.currentPassword &&
        (await this.hasher.verify(input.currentPassword, user.passwordHash));
      // Not UnauthorizedError: its 401 tells the frontend that the session ended.
      if (!valid) throw new ForbiddenError("Current password is incorrect");
    }
    // If user has no password (Google-only), allow setting one without currentPassword

    const newHash = await this.hasher.hash(input.newPassword);
    // First, so a failure never leaves an old link alive.
    await this.resetTokens.endAll(userId);
    await this.users.update(userId, { passwordHash: newHash });

    const ended = currentSessionToken
      ? await this.sessions.deleteOthersForUser(userId, currentSessionToken)
      : (await this.sessions.deleteAllForUser(userId), []);
    for (const sessionToken of ended)
      this.notifier.accessRevoked({ kind: "session", sessionToken });
    if (!currentSessionToken) this.notifier.accessRevoked({ kind: "user-sessions", userId });
  }
}
