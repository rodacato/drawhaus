import type { UserRepository } from "../../../domain/ports/user-repository";
import type { PasswordResetRepository } from "../../../domain/ports/password-reset-repository";
import type { EmailService } from "../../../domain/ports/email-service";
import { createResetToken } from "../../helpers/create-reset-token";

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
    const token = await createResetToken(this.resetTokens, user.id);
    await this.emailService.sendPasswordResetEmail(user.email, token);
  }
}
