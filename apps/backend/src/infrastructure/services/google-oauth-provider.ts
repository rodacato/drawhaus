import type {
  OAuthProviderPort,
  OAuthTokens,
  OAuthProfile,
} from "../../domain/ports/oauth-provider";
import { GOOGLE_DRIVE_SCOPE } from "../../domain/entities/oauth-token";
import type { ConfigProvider } from "./config-provider";

type GoogleTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope: string;
};

type GoogleUserInfo = {
  id: string;
  email: string;
  name: string;
  picture?: string;
};

export class GoogleOAuthProvider implements OAuthProviderPort {
  constructor(private readonly configProvider: ConfigProvider) {}

  async isEnabled(): Promise<boolean> {
    const { clientId, clientSecret, redirectUri } = await this.credentials();
    return !!(clientId && clientSecret && redirectUri);
  }

  async getAuthorizationUrl(
    state: string,
    scopes: string[] = ["openid", "email", "profile"],
  ): Promise<string> {
    const { clientId, redirectUri } = await this.credentials();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: scopes.join(" "),
      state,
      access_type: "offline",
      prompt: "consent",
    });
    // Not on a plain sign-in: Google would hand back Drive to someone who disconnected it here.
    if (scopes.includes(GOOGLE_DRIVE_SCOPE)) params.set("include_granted_scopes", "true");
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(code: string): Promise<OAuthTokens> {
    const { clientId, clientSecret, redirectUri } = await this.credentials();
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Google token exchange failed: ${body}`);
    }

    const data = (await response.json()) as GoogleTokenResponse;
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      tokenExpiresAt: new Date(Date.now() + data.expires_in * 1000),
      scopes: data.scope,
    };
  }

  async fetchUserInfo(accessToken: string): Promise<OAuthProfile> {
    const response = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new Error("Failed to fetch Google user info");
    }

    const user = (await response.json()) as GoogleUserInfo;
    return {
      providerId: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.picture ?? null,
    };
  }

  private async credentials() {
    const [clientId, clientSecret, redirectUri] = await Promise.all([
      this.configProvider.get("GOOGLE_CLIENT_ID"),
      this.configProvider.get("GOOGLE_CLIENT_SECRET"),
      this.configProvider.get("GOOGLE_REDIRECT_URI"),
    ]);
    return { clientId, clientSecret, redirectUri };
  }
}
