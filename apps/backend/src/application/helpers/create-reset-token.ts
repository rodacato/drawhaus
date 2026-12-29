import crypto from "node:crypto";
import type { PasswordResetRepository } from "../../domain/ports/password-reset-repository";

const LIFETIME_MS = 60 * 60 * 1000;

export async function createResetToken(
  resetTokens: PasswordResetRepository,
  userId: string,
): Promise<string> {
  const token = crypto.randomBytes(32).toString("base64url");
  await resetTokens.create({ userId, token, expiresAt: new Date(Date.now() + LIFETIME_MS) });
  return token;
}
