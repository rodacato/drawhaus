import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { config } from "../../infrastructure/config";
import { redirectUriProblem } from "../../infrastructure/own-redirect-uri";

const original = { apiHost: config.apiHost, frontendUrl: config.frontendUrl };
const envUri = process.env.GOOGLE_REDIRECT_URI;
const google = (value: string) => redirectUriProblem("GOOGLE_REDIRECT_URI", value);

beforeEach(() => {
  delete process.env.GOOGLE_REDIRECT_URI;
  Object.assign(config, { apiHost: "api.example.test", frontendUrl: "https://app.example.test" });
});

afterEach(() => {
  Object.assign(config, original);
  if (envUri !== undefined) process.env.GOOGLE_REDIRECT_URI = envUri;
  else delete process.env.GOOGLE_REDIRECT_URI;
});

describe("redirectUriProblem", () => {
  it("accepts the callback of each provider on the hosts of this server", () => {
    assert.equal(google("https://api.example.test/api/auth/google/callback"), null);
    assert.equal(google("https://app.example.test/api/auth/google/callback"), null);
    const github = "https://api.example.test/api/auth/github/callback";
    assert.equal(redirectUriProblem("GH_REDIRECT_URI", github), null);
  });

  it("accepts the host that the environment already uses", () => {
    process.env.GOOGLE_REDIRECT_URI = "https://old.example.test/api/auth/google/callback";
    assert.equal(google("https://old.example.test/api/auth/google/callback"), null);
  });

  for (const value of [
    "https://evil.test/api/auth/google/callback",
    "https://api.example.test:8443/api/auth/google/callback",
    "https://api.example.test.evil.test/api/auth/google/callback",
    "https://api.example.test@evil.test/api/auth/google/callback",
    "https://evil.test/#https://api.example.test/api/auth/google/callback",
    "https://api.example.test/api/auth/google/callback?next=https://evil.test",
    "https://api.example.test/api/auth/github/callback",
    "https://api.example.test/share/abc",
    "http://api.example.test/api/auth/google/callback",
    "not a url",
  ]) {
    it(`refuses ${value}`, () => assert.match(google(value) ?? "", /redirect URI/));
  }

  it("accepts another port only on a development machine", () => {
    Object.assign(config, { apiHost: "", frontendUrl: "http://localhost:5173" });
    assert.equal(google("http://localhost:4000/api/auth/google/callback"), null);
    assert.ok(google("http://evil.test:4000/api/auth/google/callback"));
  });

  it("leaves the other keys alone", () => {
    assert.equal(redirectUriProblem("FROM_EMAIL", "hi@evil.test"), null);
  });
});
