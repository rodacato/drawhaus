#!/usr/bin/env node
// Goes from an empty install to the first diagram of an agent, as a new user would.
// Needs a database without users, because it creates the first one.
// Usage: node bin/check-install.mjs [http://localhost:5173]
import { randomBytes } from "node:crypto";

const base = process.argv[2] ?? "http://localhost:5173";
let cookie = "";

async function call(path, { data, headers } = {}) {
  const res = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Origin: base, Cookie: cookie, ...headers },
    body: data && JSON.stringify(data),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} answered ${res.status}: ${text.slice(0, 300)}`);
  const set = res.headers.getSetCookie().map((line) => line.split(";")[0]);
  if (set.length > 0) cookie = set.join("; ");
  return text;
}

async function waitForApp() {
  const end = Date.now() + 120_000;
  for (;;) {
    try {
      return await call("/health");
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}

function expect(what, ok, detail) {
  if (!ok) throw new Error(`${what}: ${detail}`);
  console.log(`ok  ${what}`);
}

await waitForApp();
expect("the page loads", (await call("/")).includes('id="root"'), "no app in the page");

const password = randomBytes(12).toString("base64url") + "1!";
const admin = { name: "First admin", email: "admin@drawhaus.test", password };
const { user } = JSON.parse(await call("/api/auth/register", { data: admin }));
expect("the first account is the admin", user.role === "admin", JSON.stringify(user));

const { workspaces } = JSON.parse(await call("/api/workspaces"));
const { plainKey } = JSON.parse(
  await call("/api/api-keys", { data: { name: "check", workspaceId: workspaces[0].id } }),
);
const answer = JSON.parse(
  await call("/mcp", {
    headers: {
      Authorization: `Bearer ${plainKey}`,
      Accept: "application/json, text/event-stream",
      Cookie: "",
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "draw",
        arguments: { title: "First diagram", mermaid: "flowchart LR\n person --> agent" },
      },
    },
  }),
);
const text = answer.result?.content?.[0]?.text ?? JSON.stringify(answer);
expect("an agent draws over MCP", !answer.result?.isError && text.includes(`${base}/board/`), text);
