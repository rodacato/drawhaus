import type { UserRepository } from "../../../domain/ports/user-repository";
import type { SessionRepository } from "../../../domain/ports/session-repository";
import type { SiteSettingsRepository } from "../../../domain/ports/site-settings-repository";
import type { Hasher } from "../../../domain/ports/hasher";
import { ConflictError, ForbiddenError } from "../../../domain/errors";

export class RegisterUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: Hasher,
    private readonly siteSettings: SiteSettingsRepository,
  ) {}

  async needsSetup(): Promise<boolean> {
    const count = await this.users.count();
    return count === 0;
  }

  async execute(input: { email: string; name: string; password: string }) {
    const email = input.email.toLowerCase();
    const userCount = await this.users.count();
    const isFirstUser = userCount === 0;

    // Gate registration unless it's the first user
    if (!isFirstUser) {
      const settings = await this.siteSettings.get();
      if (!settings.registrationOpen) {
        throw new ForbiddenError();
      }
    }

    // After the gate, so a closed instance does not say which emails have an account.
    const existing = await this.users.findByEmail(email);
    if (existing) throw new ConflictError("Email already registered");

    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.users.create({ email, name: input.name, passwordHash });

    // First user becomes admin and auto-completes setup
    if (isFirstUser) {
      await this.users.adminUpdate(user.id, { role: "admin" });
      user.role = "admin";
      await this.siteSettings.update({ setupCompleted: true });
    }

    const session = await this.sessions.create(user.id);

    return {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      sessionToken: session.token,
    };
  }
}
