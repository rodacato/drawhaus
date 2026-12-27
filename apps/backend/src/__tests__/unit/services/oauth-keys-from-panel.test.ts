import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { ConfigProvider } from "../../../infrastructure/services/config-provider";
import { GitHubOAuthProvider } from "../../../infrastructure/services/github-oauth-provider";
import { GoogleOAuthProvider } from "../../../infrastructure/services/google-oauth-provider";
import { GoogleTokenRefresher } from "../../../infrastructure/services/google-token-refresh";
import { InMemoryIntegrationSecretsRepository } from "../../fakes/in-memory-integration-secrets-repository";
import { InMemoryOAuthTokenRepository } from "../../fakes/in-memory-oauth-token-repository";

let secrets: InMemoryIntegrationSecretsRepository;
let configProvider: ConfigProvider;

/** What PATCH /api/admin/integrations does with a value from the panel. */
async function saveInPanel(values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) {
    await secrets.set(key, value);
    configProvider.invalidate(key);
  }
}

function mockTokenEndpoint() {
  return mock.method(globalThis, "fetch", async () =>
    Response.json({ access_token: "new", expires_in: 3600, scope: "" }),
  );
}

beforeEach(() => {
  secrets = new InMemoryIntegrationSecretsRepository();
  configProvider = new ConfigProvider(secrets);
});

afterEach(() => mock.restoreAll());

describe("OAuth keys saved in the admin panel", () => {
  it("turn on Google for a provider that is already running, and reach Google", async () => {
    const google = new GoogleOAuthProvider(configProvider);
    assert.equal(await google.isEnabled(), false);

    await saveInPanel({
      GOOGLE_CLIENT_ID: "panel-id",
      GOOGLE_CLIENT_SECRET: "panel-secret",
      GOOGLE_REDIRECT_URI: "https://api.test/google",
    });

    assert.equal(await google.isEnabled(), true);
    const url = new URL(await google.getAuthorizationUrl("s"));
    assert.equal(url.searchParams.get("client_id"), "panel-id");
    assert.equal(url.searchParams.get("redirect_uri"), "https://api.test/google");

    const fetchMock = mockTokenEndpoint();
    await google.exchangeCode("code");
    const body = new URLSearchParams(String(fetchMock.mock.calls[0].arguments[1]?.body));
    assert.equal(body.get("client_secret"), "panel-secret");
  });

  it("turn on GitHub for a provider that is already running, and reach GitHub", async () => {
    const github = new GitHubOAuthProvider(configProvider);
    assert.equal(await github.isEnabled(), false);

    await saveInPanel({
      GH_CLIENT_ID: "panel-id",
      GH_CLIENT_SECRET: "panel-secret",
      GH_REDIRECT_URI: "https://api.test/github",
    });

    assert.equal(await github.isEnabled(), true);
    const url = new URL(await github.getAuthorizationUrl("s"));
    assert.equal(url.searchParams.get("client_id"), "panel-id");

    const fetchMock = mockTokenEndpoint();
    await github.exchangeCode("code");
    const body = JSON.parse(String(fetchMock.mock.calls[0].arguments[1]?.body));
    assert.equal(body.client_secret, "panel-secret");
    assert.equal(body.redirect_uri, "https://api.test/github");
  });

  it("win over the environment when the Drive token is refreshed", async (t) => {
    process.env.GOOGLE_CLIENT_ID = "env-id";
    t.after(() => delete process.env.GOOGLE_CLIENT_ID);
    await saveInPanel({ GOOGLE_CLIENT_ID: "panel-id", GOOGLE_CLIENT_SECRET: "panel-secret" });
    const tokens = new InMemoryOAuthTokenRepository();
    await tokens.upsert({
      userId: "u",
      provider: "google",
      accessToken: "old",
      refreshToken: "refresh",
      tokenExpiresAt: new Date(0),
      scopes: "drive.file",
    });
    const fetchMock = mockTokenEndpoint();

    await new GoogleTokenRefresher(tokens, configProvider).getValidAccessToken("u");

    const body = new URLSearchParams(String(fetchMock.mock.calls[0].arguments[1]?.body));
    assert.equal(body.get("client_id"), "panel-id");
    assert.equal(body.get("client_secret"), "panel-secret");
  });
});
