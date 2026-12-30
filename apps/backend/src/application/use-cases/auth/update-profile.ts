import type { UserRepository } from "../../../domain/ports/user-repository";
import type { PasswordResetRepository } from "../../../domain/ports/password-reset-repository";
import { ConflictError, NotFoundError } from "../../../domain/errors";

export class UpdateProfileUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly resetTokens: PasswordResetRepository,
  ) {}

  async execute(userId: string, input: { name?: string; email?: string }) {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundError("User");

    const email = input.email?.toLowerCase();
    const emailChanges = !!email && email !== user.email;
    if (emailChanges) {
      const existing = await this.users.findByEmail(email);
      if (existing) throw new ConflictError("Email already in use");
    }

    // They were sent to the old address. First, so a failure never leaves one alive.
    if (emailChanges) await this.resetTokens.endAll(userId);

    const updated = await this.users.update(userId, {
      name: input.name,
      email,
    });
    if (!updated) throw new NotFoundError("User");

    return { id: updated.id, email: updated.email, name: updated.name };
  }
}
