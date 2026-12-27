import type { UserRepository } from "../../../domain/ports/user-repository";
import type { SessionRepository } from "../../../domain/ports/session-repository";
import type { Hasher } from "../../../domain/ports/hasher";
import type { AuditLogger } from "../../../domain/ports/audit-logger";
import { UnauthorizedError, ForbiddenError } from "../../../domain/errors";

export class LoginUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: Hasher,
    private readonly audit: AuditLogger,
  ) {}

  async execute(input: { email: string; password: string }) {
    const email = input.email.toLowerCase();
    const user = await this.users.findByEmail(email);

    // Before anything else about the account, so every refusal looks the same and takes the same time.
    const valid = await this.hasher.verify(input.password, user?.passwordHash ?? null);
    if (!user || !valid) throw new UnauthorizedError();

    if (user.disabled) throw new ForbiddenError();

    const session = await this.sessions.create(user.id);
    this.audit.log({ actor: user.id, action: "user.login" });
    return {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      sessionToken: session.token,
    };
  }
}
