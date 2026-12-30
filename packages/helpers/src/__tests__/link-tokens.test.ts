import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hideLinkTokens, withoutLinkTokens } from "../link-tokens.js";

describe("hideLinkTokens", () => {
  const hidden: [string, string][] = [
    ["/api/auth/reset-password/s3cret", "/api/auth/reset-password/[hidden]"],
    ["/api/auth/invite/s3cret", "/api/auth/invite/[hidden]"],
    ["/api/workspaces/invite/s3cret", "/api/workspaces/invite/[hidden]"],
    ["/api/share/link/s3cret", "/api/share/link/[hidden]"],
    ["/api/share/link/s3cret/?x=1", "/api/share/link/[hidden]/?x=1"],
    ["/API/Share/Link/s3cret", "/API/Share/Link/[hidden]"],
    ["/api/board-files/shared/s3cret/f1", "/api/board-files/shared/[hidden]/f1"],
    [
      "/api/auth/google/callback?state=s3cret&code=s3cret&scope=email",
      "/api/auth/google/callback?state=[hidden]&code=[hidden]&scope=email",
    ],
    ["/reset-password/s3cret", "/reset-password/[hidden]"],
    ["/workspace-invite/s3cret?x=1", "/workspace-invite/[hidden]?x=1"],
    ["/register?invite=s3cret", "/register?invite=[hidden]"],
    ["/login?redirect=/workspace-invite/s3cret", "/login?redirect=[hidden]"],
    ["code=s3cret&scope=email", "code=[hidden]&scope=email"],
    ["GET https://x.test/share/s3cret failed", "GET https://x.test/share/[hidden] failed"],
    ["/embed/s3cret", "/embed/[hidden]"],
    [
      "https://api.example.test/api/auth/reset-password/s3cret",
      "https://api.example.test/api/auth/reset-password/[hidden]",
    ],
  ];
  for (const [url, expected] of hidden) {
    it(`hides the token of ${url}`, () => assert.equal(hideLinkTokens(url), expected));
  }

  for (const url of [
    "/api/auth/reset-password",
    "/api/share/8c5e",
    "/api/diagrams?workspaceId=8c5e&q=code",
    "/v1/diagrams/8c5e",
  ]) {
    it(`keeps ${url}`, () => assert.equal(hideLinkTokens(url), url));
  }
});

describe("withoutLinkTokens", () => {
  it("cleans every text of a report, however deep, and leaves the rest", () => {
    const live = { url: "/share/s3cret" };
    const report = {
      message: "boom",
      request: {
        url: "https://x.test/reset-password/s3cret",
        headers: { Referer: "/invite/s3cret" },
      },
      breadcrumbs: [{ data: { url: "/api/auth/reset-password/s3cret", status_code: 200 } }],
      attributes: { "url.query": { value: "state=s3cret&code=s3cret", type: "string" } },
      sdkProcessingMetadata: { live },
    };
    Object.assign(report, { self: report });

    const { sdkProcessingMetadata, ...sent } = withoutLinkTokens(report);
    Object.assign(sent, { self: undefined });

    assert.doesNotMatch(JSON.stringify(sent), /s3cret/);
    assert.equal(sent.message, "boom");
    assert.equal(sent.breadcrumbs[0].data.status_code, 200);
    assert.equal(sdkProcessingMetadata.live.url, "/share/s3cret");
  });

  it("keeps the source files of a stack, but not a page with a token", () => {
    const source = "/app/apps/backend/dist/application/use-cases/share/resolve-link.js";
    const page = "https://x.test/share/s3cret";
    const frames = [
      { filename: source, abs_path: `file://${source}` },
      { filename: page, abs_path: page },
    ];

    const [server, browser] = withoutLinkTokens({ stacktrace: { frames } }).stacktrace.frames;

    assert.deepEqual(server, { filename: source, abs_path: `file://${source}` });
    assert.equal(browser.filename, "https://x.test/share/[hidden]");
    assert.equal(browser.abs_path, "https://x.test/share/[hidden]");
  });
});
