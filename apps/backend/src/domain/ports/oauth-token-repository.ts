import type { OAuthToken } from "../entities/oauth-token";

export interface OAuthTokenRepository {
  upsert(data: {
    userId: string;
    provider: string;
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: Date;
    scopes: string;
  }): Promise<OAuthToken>;
  findByUserAndProvider(userId: string, provider: string): Promise<OAuthToken | null>;
  deleteByUserAndProvider(userId: string, provider: string): Promise<void>;
  /** False when the stored token is no longer the one that was refreshed; then nothing changes. */
  updateRefreshed(
    refreshed: { userId: string; provider: string; refreshToken: string },
    data: { accessToken: string; refreshToken: string; tokenExpiresAt: Date },
  ): Promise<boolean>;
  /** Deletes only that token, never one stored after it. */
  deleteRefused(refused: { userId: string; provider: string; refreshToken: string }): Promise<void>;
}
