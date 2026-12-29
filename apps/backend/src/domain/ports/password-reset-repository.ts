import type { PasswordResetToken } from "../entities/password-reset-token";

export interface PasswordResetRepository {
  create(data: { userId: string; token: string; expiresAt: Date }): Promise<PasswordResetToken>;
  findByToken(token: string): Promise<PasswordResetToken | null>;
  /** Ends every link of the account, and returns the ids of those that nobody had ended before. */
  endAll(userId: string): Promise<string[]>;
}
