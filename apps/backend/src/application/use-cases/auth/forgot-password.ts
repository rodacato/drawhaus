import crypto from "node:crypto";
import type { UserRepository } from "../../../domain/ports/user-repository";
import type { PasswordResetRepository } from "../../../domain/ports/password-reset-repository";
import type { EmailService } from "../../../domain/ports/email-service";

export class ForgotPasswordUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly resetTokens: PasswordResetRepository,
    private readonly emailService: EmailService,
  ) {}

  /** Whoever answers the request must not wait for `delivery`: only a real account has one. */
  async execute(email: string): Promise<{ delivery: Promise<void> }> {
    const user = await this.users.findByEmail(email.toLowerCase());
    return { delivery: user ? this.deliver(user) : Promise.resolve() };
  }

  private async deliver(user: { id: string; email: string }): Promise<void> {
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.resetTokens.create({ userId: user.id, token, expiresAt });
    await this.emailService.sendPasswordResetEmail(user.email, token);
  }
}
