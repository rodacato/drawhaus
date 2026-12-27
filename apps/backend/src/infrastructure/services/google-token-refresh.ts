import type { OAuthTokenRepository } from "../../domain/ports/oauth-token-repository";
import type { TokenRefresherPort } from "../../domain/ports/token-refresher";
import { DriveTokenError } from "../../domain/errors";
import { grantsDrive } from "../../domain/entities/oauth-token";
import type { ConfigProvider } from "./config-provider";

// invalid_client stays out: it means wrong keys (RFC 6749, 5.2), and says nothing about the token.
function refusesTheToken(body: string): boolean {
  try {
    const { error } = JSON.parse(body) as { error?: unknown };
    return error === "invalid_grant" || error === "unauthorized_client";
  } catch {
    return false;
  }
}

export class GoogleTokenRefresher implements TokenRefresherPort {
  constructor(
    private readonly oauthTokens: OAuthTokenRepository,
    private readonly configProvider: ConfigProvider,
  ) {}

  async getValidAccessToken(userId: string): Promise<string> {
    const token = await this.oauthTokens.findByUserAndProvider(userId, "google");
    if (!token) throw new DriveTokenError();
    if (!token.refreshToken) throw new DriveTokenError("No refresh token available");

    if (!grantsDrive(token.scopes)) {
      throw new DriveTokenError("Google Drive scope not granted. Please reconnect Google Drive.");
    }

    // Return current token if still valid (5-minute buffer)
    if (token.tokenExpiresAt && token.tokenExpiresAt.getTime() > Date.now() + 5 * 60 * 1000) {
      return token.accessToken;
    }

    const [clientId, clientSecret] = await Promise.all([
      this.configProvider.get("GOOGLE_CLIENT_ID"),
      this.configProvider.get("GOOGLE_CLIENT_SECRET"),
    ]);

    const used = { userId, provider: "google", refreshToken: token.refreshToken };

    // Refresh the token
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: token.refreshToken,
        grant_type: "refresh_token",
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      if (refusesTheToken(body)) {
        await this.oauthTokens.deleteRefused(used);
        throw new DriveTokenError("Google access revoked. Please reconnect.");
      }
      throw new Error(`Token refresh failed: ${body}`);
    }

    const data = (await response.json()) as {
      access_token: string;
      expires_in: number;
      refresh_token?: string;
    };
    const expiresAt = new Date(Date.now() + data.expires_in * 1000);

    const stillConnected = await this.oauthTokens.updateRefreshed(used, {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? token.refreshToken,
      tokenExpiresAt: expiresAt,
    });
    if (!stillConnected) throw new DriveTokenError();

    return data.access_token;
  }
}
