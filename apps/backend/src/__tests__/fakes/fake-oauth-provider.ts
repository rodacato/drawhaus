import type {
  OAuthProviderPort,
  OAuthTokens,
  OAuthProfile,
} from "../../domain/ports/oauth-provider";

export class FakeOAuthProvider implements OAuthProviderPort {
  enabled = false;
  tokens: OAuthTokens = { accessToken: "fake-access-token", scopes: "" };
  profile: OAuthProfile = { providerId: "fake-id", email: null, name: null, avatarUrl: null };

  async isEnabled(): Promise<boolean> {
    return this.enabled;
  }

  async getAuthorizationUrl(state: string): Promise<string> {
    return `https://oauth.test/authorize?state=${state}`;
  }

  async exchangeCode(): Promise<OAuthTokens> {
    return this.tokens;
  }

  async fetchUserInfo(): Promise<OAuthProfile> {
    return this.profile;
  }
}
