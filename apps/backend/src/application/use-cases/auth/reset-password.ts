import type { UserRepository } from "../../../domain/ports/user-repository";
import type { SessionRepository } from "../../../domain/ports/session-repository";
import type { PasswordResetRepository } from "../../../domain/ports/password-reset-repository";
import type { Hasher } from "../../../domain/ports/hasher";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import type { PasswordResetToken } from "../../../domain/entities/password-reset-token";
import { NotFoundError, ExpiredError, ConflictError } from "../../../domain/errors";

const alreadyUsed = () => new ConflictError("This reset link has already been used");

export class ResetPasswordUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly resetTokens: PasswordResetRepository,
    private readonly hasher: Hasher,
    private readonly notifier: RealtimeNotifier,
  ) {}

  async validate(token: string): Promise<{ valid: boolean }> {
    try {
      await this.assertUsableResetToken(token);
      return { valid: true };
    } catch {
      return { valid: false };
    }
  }

  async execute(input: { token: string; newPassword: string }): Promise<void> {
    const reset = await this.assertUsableResetToken(input.token);

    const passwordHash = await this.hasher.hash(input.newPassword);
    // Before the password, so two requests with the same link cannot both change it.
    const ended = await this.resetTokens.endAll(reset.userId);
    if (!ended.includes(reset.id)) throw alreadyUsed();
    await this.users.update(reset.userId, { passwordHash });

    await this.sessions.deleteAllForUser(reset.userId);
    this.notifier.accessRevoked({ kind: "user-sessions", userId: reset.userId });
  }

  private async assertUsableResetToken(token: string): Promise<PasswordResetToken> {
    const reset = await this.resetTokens.findByToken(token);
    if (!reset) throw new NotFoundError("Reset token");
    if (reset.usedAt) throw alreadyUsed();
    if (reset.expiresAt.getTime() <= Date.now()) throw new ExpiredError("Reset token");
    return reset;
  }
}
