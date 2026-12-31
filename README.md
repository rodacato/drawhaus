<p align="center">
  <img src="design/brand/generated/logo-stacked-light.svg" alt="Drawhaus" height="120" />
</p>

<h3 align="center">Your whiteboard, on your server.</h3>

<p align="center">
  An open-source whiteboard for you and your coding agents, built on Excalidraw.<br/>
  Self-hosted. No subscription. Your data, your rules.
</p>

<p align="center">
  <a href="https://rodacato.github.io/drawhaus/"><strong>rodacato.github.io/drawhaus</strong></a>
</p>

<p align="center">
  <a href="https://github.com/rodacato/drawhaus/actions/workflows/ci.yml"><img src="https://github.com/rodacato/drawhaus/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/rodacato/drawhaus/actions/workflows/ci-quality.yml"><img src="https://github.com/rodacato/drawhaus/actions/workflows/ci-quality.yml/badge.svg" alt="Quality" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React" /></a>
  <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite" /></a>
  <a href="https://expressjs.com/"><img src="https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white" alt="Express" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%E2%89%A524-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js" /></a>
  <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" /></a>
  <a href="https://github.com/excalidraw/excalidraw"><img src="https://img.shields.io/badge/Excalidraw-0.18-6965DB" alt="Excalidraw" /></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
</p>

**Code quality** (SonarQube, per workspace):

| Package                        | Quality Gate                                                                                                                                                                                                                                     | Coverage                                                                                                                                                                                                                                 | Maintainability                                                                                                                                                                                                                                     | Reliability                                                                                                                                                                                                                                           | Security                                                                                                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **backend** (`apps/backend`)   | [![Quality Gate](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-backend&metric=alert_status&token=sqb_51fa06357141603164d6f9f97c74a5c643b5f913)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-backend)   | [![Coverage](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-backend&metric=coverage&token=sqb_51fa06357141603164d6f9f97c74a5c643b5f913)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-backend)   | [![Maintainability](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-backend&metric=sqale_rating&token=sqb_51fa06357141603164d6f9f97c74a5c643b5f913)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-backend)   | [![Reliability](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-backend&metric=reliability_rating&token=sqb_51fa06357141603164d6f9f97c74a5c643b5f913)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-backend)   | [![Security](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-backend&metric=security_rating&token=sqb_51fa06357141603164d6f9f97c74a5c643b5f913)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-backend)   |
| **frontend** (`apps/frontend`) | [![Quality Gate](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-frontend&metric=alert_status&token=sqb_664c936aad7f42bda3c4aa5e342d2b5282f32068)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-frontend) | [![Coverage](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-frontend&metric=coverage&token=sqb_664c936aad7f42bda3c4aa5e342d2b5282f32068)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-frontend) | [![Maintainability](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-frontend&metric=sqale_rating&token=sqb_664c936aad7f42bda3c4aa5e342d2b5282f32068)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-frontend) | [![Reliability](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-frontend&metric=reliability_rating&token=sqb_664c936aad7f42bda3c4aa5e342d2b5282f32068)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-frontend) | [![Security](https://sonarqube.notdefined.dev/api/project_badges/measure?project=drawhaus-frontend&metric=security_rating&token=sqb_664c936aad7f42bda3c4aa5e342d2b5282f32068)](https://sonarqube.notdefined.dev/dashboard?id=drawhaus-frontend) |

---

## What is Drawhaus?

Drawhaus is an open-source whiteboard built on Excalidraw's editor, for people who work with coding agents. You sketch an idea or an agent draws one, you discuss it on the same board, and it ends up as code. It runs on your server, with accounts, sharing, history and comments included, and no paid plan.

Agents connect over [MCP](#connect-an-agent-mcp), with nothing to install, or through the [REST API](#public-api-v1).

![A board that an agent drew over MCP, with a comment and the answer of the agent](apps/frontend/public/screenshots/screenshot-agent.png)

### Features

- **Full Excalidraw editor** — all the drawing tools you know, with a shape library that stays with your account
- **Diagram as code** — paste Mermaid or PlantUML and get editable shapes
- **MCP endpoint** — an agent draws, reads what you changed by hand, answers your comments and changes the diagram while you watch
- **REST API** — create and update diagrams from a script or an agent, and get any of them as a PNG for your README
- **Real-time collaboration** — live cursors and selections, presence, viewport follow
- **Version history** — snapshots you can preview and restore
- **Share links** — invite collaborators with editor/viewer roles and expiration
- **Guest access** — join via share token, no account required
- **Comments** — threaded discussions with resolve/unresolve workflow
- **Folders & search** — find a diagram by its title or by the text on it
- **Trash** — deleted diagrams can be restored for 30 days
- **Command palette** — find any action of a board by its name
- **Admin panel** — user management, metrics, invite flow, registration toggle
- **Dark/light theme** — system-aware with manual toggle
- **Auto-save & thumbnails** — never lose work, see previews on dashboard
- **Self-hosted** — deploy with Docker + Kamal, or run locally

---

## Quick Start

The fastest path is Docker Compose — it runs the whole stack (frontend, backend, PostgreSQL,
Redis) with hot reload:

```bash
cp .env.example .env   # optional — defaults work out of the box
docker compose up
```

Then open **http://localhost:5173**, press **Get Started** and create the first admin.

**See [GETTING_STARTED.md](GETTING_STARTED.md) for the full guide** — all three run paths
(Docker Compose, Dev Container, bare metal), enabling social login, and
troubleshooting.

---

## Environment Variables

### Backend — Infrastructure

> These must be set as env vars (GitHub Actions secrets or deploy config). They are needed at server boot before DB is available and **cannot** be moved to the database.

| Variable          | Required   | Default                 | Description                                                                                                                                                      |
| ----------------- | ---------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`    | Yes        | —                       | PostgreSQL connection string                                                                                                                                     |
| `SESSION_SECRET`  | Yes (prod) | `dev-secret`            | Session cookie signing key                                                                                                                                       |
| `PORT`            | No         | `4000`                  | Server port                                                                                                                                                      |
| `METRICS_ENABLED` | No         | `false`                 | Set to `true` to expose Prometheus `GET /metrics`. Opt-in — left off, there's no endpoint and no instrumentation overhead                                        |
| `METRICS_TOKEN`   | No         | —                       | Bearer token guarding `/metrics`. **Required** when metrics are enabled — without it the endpoint returns 404 in every environment                               |
| `FRONTEND_URL`    | Yes (prod) | `http://localhost:5173` | Public frontend URL: CORS and socket origin, links in emails, OAuth redirects. Must be an absolute `http(s)` URL in production; Kamal derives it from `APP_HOST` |
| `API_HOST`        | No         | —                       | Public host of the API, no scheme, when it is not the one of `FRONTEND_URL`. The admin panel only accepts OAuth redirect URIs on these hosts; Kamal sets it      |
| `COOKIE_DOMAIN`   | No         | —                       | Cookie domain for subdomain sharing (e.g. `.drawhaus.dev`)                                                                                                       |
| `REDIS_URL`       | No         | —                       | Redis connection string. Required for multi-container deployments (Socket.IO scaling)                                                                            |
| `ENCRYPTION_KEY`  | No         | —                       | 32-byte hex key for encrypting integration secrets and webhook secrets in DB. Generate with `openssl rand -hex 32`                                               |
| `BACKUP_PATH`     | No         | `/data/backups`         | Directory to store backup files (filesystem path, must be an env var)                                                                                            |
| `PG_BIN_PATH`     | No         | —                       | Directory with `pg_dump` and `psql`, of the server's major version, when backups and restores should not use the ones they find on their own                     |

> **Backup schedule, retention, and enable/disable** are configured from the admin panel (Settings → Database Backups) or during the setup wizard. They are stored in the `site_settings` table. Env vars `BACKUP_ENABLED`, `BACKUP_CRON`, and `BACKUP_RETENTION_DAYS` are used as fallback defaults only if the DB values are not yet set.

### Backend — Integration Secrets (DB-configurable)

> When `ENCRYPTION_KEY` is set, the Google, GitHub and email keys can be managed from the **admin panel** (Settings → Site Settings) instead of env vars; the `SENTRY_*` ones are env vars only. The app checks the DB first, then falls back to env vars. A saved key works without a restart (with several backend containers, the others take it within a minute). Google and GitHub sign-in each need their client ID, client secret and redirect URI. Each change is recorded in the audit log, with the name of the key and never its value. With another Google client, people have to connect Google Drive again. After migrating to the DB, you can remove these from GitHub secrets.

| Variable                    | Default                              | Description                                                                                                              |
| --------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `GOOGLE_CLIENT_ID`          | —                                    | Google OAuth client ID. Leave blank to disable Google login                                                              |
| `GOOGLE_CLIENT_SECRET`      | —                                    | Google OAuth client secret                                                                                               |
| `GOOGLE_REDIRECT_URI`       | —                                    | Google OAuth callback URL (e.g. `https://api.yourdomain.com/api/auth/google/callback`). Kamal derives it from `API_HOST` |
| `GH_CLIENT_ID`              | —                                    | GitHub OAuth client ID. Leave blank to disable GitHub login. Uses `GH_` prefix because GitHub reserves `GITHUB_`         |
| `GH_CLIENT_SECRET`          | —                                    | GitHub OAuth client secret                                                                                               |
| `GH_REDIRECT_URI`           | —                                    | GitHub OAuth callback URL (e.g. `https://api.yourdomain.com/api/auth/github/callback`). Kamal derives it from `API_HOST` |
| `RESEND_API_KEY`            | —                                    | Resend API key. If blank, no email is sent; see `account:link`                                                           |
| `FROM_EMAIL`                | `noreply@` + the `FRONTEND_URL` host | Sender address for transactional emails                                                                                  |
| `SENTRY_DSN`                | —                                    | Sentry DSN for backend error monitoring (optional)                                                                       |
| `SENTRY_ENVIRONMENT`        | `NODE_ENV`                           | Sentry environment label (e.g. `staging`, `production`)                                                                  |
| `SENTRY_TRACES_SAMPLE_RATE` | `0`                                  | Performance tracing sample rate (0..1)                                                                                   |

### Frontend

| Variable                  | Required | Default     | Description                                                                               |
| ------------------------- | -------- | ----------- | ----------------------------------------------------------------------------------------- |
| `VITE_API_URL`            | No       | —           | Backend URL. Leave empty in dev (Vite proxy handles it); Kamal derives it from `API_HOST` |
| `VITE_WS_URL`             | No       | —           | WebSocket URL. Leave empty in dev; Kamal derives it from `API_HOST`                       |
| `VITE_GOOGLE_API_KEY`     | No       | —           | Google Picker API key for Drive file browser. Leave blank to disable                      |
| `VITE_SENTRY_DSN`         | No       | —           | Sentry DSN for frontend error monitoring. Leave blank to disable                          |
| `VITE_SENTRY_ENVIRONMENT` | No       | Vite `MODE` | Sentry environment label baked into the bundle                                            |

> **Local dev:** Copy `.env.example` to `.env` — Docker Compose loads it automatically. For production, configure secrets in GitHub Actions (see [Deployment](#deployment)).

---

## Commands

| Command                                               | Description                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| `npm run dev`                                         | Start frontend + backend concurrently                                         |
| `npm run dev:frontend`                                | Frontend only (Vite on :5173)                                                 |
| `npm run dev:backend`                                 | Backend only (Express on :4000)                                               |
| `npm run build`                                       | Production build (both workspaces)                                            |
| `npm run build:packages`                              | Build `packages/*`, which both apps import (`npm run dev` does it first)      |
| `node bin/check-install.mjs`                          | On an empty install: first admin, API key and a diagram drawn over MCP        |
| `npm run lint`                                        | Lint all workspaces                                                           |
| `npm run typecheck`                                   | Type-check all workspaces                                                     |
| `npm test --workspace=backend`                        | Run backend unit & integration tests                                          |
| `npm run test:pg --workspace=backend`                 | Run backend repository tests against a real PostgreSQL (`*_test` database)    |
| `cd e2e && npm test`                                  | Run Playwright end-to-end tests (starts its own servers; needs a `*_e2e` DB)  |
| `cd e2e && npm run test:smoke`                        | Run only the `@smoke` subset that gates every PR                              |
| `cd e2e && npm run test:ui`                           | Open Playwright test runner UI                                                |
| `npm run db:seed`                                     | Seed database with test data                                                  |
| `npm run db:reset`                                    | Drop all tables, recreate schema, and seed                                    |
| `npm run db:backup --workspace=backend`               | Back up the database, and delete backups past the retention (`-- --keep-old`) |
| `npm run db:restore --workspace=backend`              | List the backups that can be restored                                         |
| `npm run db:restore --workspace=backend -- <file>`    | Replace the database with a backup, or `latest`; stop the backend first       |
| `npm run account:link --workspace=backend -- <email>` | Print the reset link or invitations of an email, when no emails are sent      |
| `npm run docs:lint`                                   | Lint OpenAPI spec with Redocly                                                |
| `npm run docs:build`                                  | Build static API docs to `docs/api/`                                          |
| `npm run docs:preview`                                | Preview API docs locally                                                      |
| `npm run build --workspace=@drawhaus/helpers`         | Build helpers package                                                         |
| `npm test --workspace=@drawhaus/helpers`              | Run helpers tests (90 tests)                                                  |

---

## Deployment

The frontend, the backend, PostgreSQL and Redis run on one server, deployed with **Kamal** from GitHub Actions. Setting up the server, the secrets, the first deploy and the daily commands are in the [deploy guide](docs/guides/kamal-deploy.md).

### Observability

The backend can expose Prometheus metrics via [`prom-client`](https://github.com/siimon/prom-client). It's **opt-in** — set `METRICS_ENABLED=true`; otherwise there's no endpoint and no instrumentation overhead.

- **Default metrics** — process memory, GC, and event-loop lag (`collectDefaultMetrics`).
- **`http_request_duration_seconds`** — request-latency histogram labelled by `method`, matched `route` (e.g. `/api/diagrams/:id`, never the raw URL), and `status_code`.
- **`drawhaus_active_collaborators`** — gauge of currently connected real-time collaboration clients (Socket.IO). This is the product's core value and main load driver; it's per-process, so `sum()` across instances in PromQL when running multi-container.

`/metrics` is served on the **public hostname** (same `PORT`, behind kamal-proxy/Cloudflare) and gated by a **bearer token** (`METRICS_TOKEN`), so scraping works like any external service — point your Prometheus at `https://your-api-host/metrics` with an `Authorization: Bearer <token>` header, from anywhere, surviving a host migration with no network rewiring. The token is **required**: with metrics enabled but no token set, the endpoint returns 404 (wrong token: 401) instead of exposing data unauthenticated.

```yaml
# prometheus.yml
scrape_configs:
  - job_name: drawhaus
    metrics_path: /metrics
    scheme: https
    authorization:
      credentials: <METRICS_TOKEN>
    static_configs:
      - targets: ["your-api-host"]
```

---

## API Overview

The endpoints that a script, an agent or a monitor can use. `/api/*` serves the app, and can change in any version.

### Health & Status

| Method | Endpoint       | Description                                                                                                                                                                  |
| ------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/health`      | Health check (DB status, uptime)                                                                                                                                             |
| `GET`  | `/api/version` | App version, commit, deploy date                                                                                                                                             |
| `GET`  | `/metrics`     | Prometheus metrics (default + HTTP histogram + active collaborators). Opt-in (`METRICS_ENABLED`), bearer-token gated (`METRICS_TOKEN`) — see [Observability](#observability) |

While maintenance mode is on, `/api`, `/v1` and `/mcp` answer `503` with a `Retry-After` header. Health checks, signing in to an existing account and the requests of an admin's session still work. An API key does not, not even one of an admin. A request with an ended session gets a `401`, so an admin knows to sign in again.

### Public API `/v1/`

All `/v1/` endpoints (except health) require `Authorization: Bearer dhk_...` and `X-Drawhaus-Client` headers. Operations are scoped to the API key's workspace. A read-only key gets a `403` for anything but a `GET`. The full contract is the [OpenAPI spec](docs/api/v1/openapi.yaml).

| Method   | Endpoint                 | Auth    | Description                                                                                                                                                                                             |
| -------- | ------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/v1/health`             | None    | Health check (DB connectivity)                                                                                                                                                                          |
| `GET`    | `/v1/workspace`          | API Key | The workspace and its folders: the mark of each one, how many diagrams it has, how many changed in the last 7 days and the comments that wait. Made for a panel outside Drawhaus                        |
| `POST`   | `/v1/draw`               | API Key | Draw from Mermaid, or from nodes and edges; a new diagram can go in a `folder`, by name                                                                                                                 |
| `POST`   | `/v1/diagrams`           | API Key | Create a diagram                                                                                                                                                                                        |
| `GET`    | `/v1/diagrams`           | API Key | List diagrams (paginated), with their tags and the comments that wait on each one. `q` searches the title and the text on the board, `tag` looks at one tag, and `folderId` in one folder, or in `none` |
| `GET`    | `/v1/diagrams/:id`       | API Key | Get diagram with scene data                                                                                                                                                                             |
| `GET`    | `/v1/diagrams/:id/image` | API Key | The board as a PNG                                                                                                                                                                                      |
| `PATCH`  | `/v1/diagrams/:id`       | API Key | Update diagram, or move it to another folder of the workspace                                                                                                                                           |
| `DELETE` | `/v1/diagrams/:id`       | API Key | Move diagram to the trash                                                                                                                                                                               |

### Connect an agent (MCP)

The backend serves MCP over HTTP at `/mcp`, with the same API keys as `/v1/`. Create a key in **Settings → API Keys**, then:

```bash
# Claude Code
claude mcp add --transport http --scope user drawhaus https://api.example.com/mcp \
  --header "Authorization: Bearer $DRAWHAUS_API_KEY"

# To change the key later, first run: claude mcp remove drawhaus

# Codex reads the key from the variable each time it runs
codex mcp add drawhaus --url https://api.example.com/mcp \
  --bearer-token-env-var DRAWHAUS_API_KEY
```

| Method | Endpoint | Auth    | Description                                  |
| ------ | -------- | ------- | -------------------------------------------- |
| `POST` | `/mcp`   | API Key | MCP (streamable HTTP, stateless, JSON reply) |

| Tool    | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `guide` | Tells the agent how to make a board that a person understands: when to draw, which form to use, how much to put in it, and examples. The agent calls it before its first diagram                                                                                                                                                                                                                                                                                                                                                     |
| `draw`  | Draws from Mermaid, or from nodes and edges, and returns the URL. With `diagramId` it redraws that board; the previous content stays in its version history. The answer names what came out hard to read: shapes that overlap, text that does not fit, arrows through a shape and the text of an arrow over something else. A new diagram can go in a `folder` of the workspace, by its name; it has to exist. A box can hold a `detail` or a block of `code` under its label, and `notes` are tied to the shape that they are about |
| `edit`  | Adds, changes or removes shapes and connections by id. Everything else stays where it is, also what a person drew or moved. It also names what is hard to read around what changed. With `folder` it moves the board to a folder that exists, or out of the one it is in; only the owner of the board can                                                                                                                                                                                                                            |
| `view`  | Describes a board in words, also what a person drew by hand. An arrow or a text that is near something but not attached to it is marked as a guess. It also lists the open comments, with the shape each one is about                                                                                                                                                                                                                                                                                                                |
| `image` | Returns a picture of the board, so the agent can check how it looks                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `reply` | Answers a comment on the board, signed with the name of the API key. Only a person resolves a comment                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `find`  | Finds diagrams of the workspace by title or by the text on them, in all of it, in one `folder` or in none, or with one `tag`, and names the folder and the tags of each one. Without a text it starts with the folders: how many diagrams each one has, how many changed in the last 7 days, and the comments that wait for an agent or for the person                                                                                                                                                                               |

There is no tool to delete, on purpose. An agent with a read-only key only gets `guide`, `view`, `image` and `find`.

To tell another system when a diagram changes, use [webhooks](docs/guides/webhooks.md).

To keep a picture in a repository, download it from the API:

```bash
curl https://api.example.com/v1/diagrams/$DIAGRAM_ID/image -o docs/login.png \
  -H "Authorization: Bearer $DRAWHAUS_API_KEY" -H "X-Drawhaus-Client: curl"
```

**The agent learns from the server.** There is nothing else to install: the server tells the agent when to draw, and its `guide` tool says how. Settings → API Keys has the commands for each agent and a first prompt to try.

[`skills/drawhaus`](skills/drawhaus/SKILL.md) is optional. It makes an agent think of a diagram more often, and follows the same `guide`. From a clone of this repo:

```bash
# Claude Code, for all your projects
mkdir -p ~/.claude/skills && cp -R skills/drawhaus ~/.claude/skills/
```

For another agent that reads `SKILL.md` files, copy the folder to where it keeps its skills.

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, the tests and the pull request rules.

---

## Documentation

| Document                                     | Description                                                     |
| -------------------------------------------- | --------------------------------------------------------------- |
| [GETTING_STARTED.md](GETTING_STARTED.md)     | Run Drawhaus locally — all paths, social login, troubleshooting |
| [CHANGELOG.md](CHANGELOG.md)                 | Full version history                                            |
| [docs/ROADMAP.md](docs/ROADMAP.md)           | How we prioritize and what we will not build                    |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit together                                      |
| [docs/VISION.md](docs/VISION.md)             | Mission, principles and what comes next                         |
| [docs/WORKFLOW.md](docs/WORKFLOW.md)         | How work reaches a PR, and the ADR format                       |
| [design/brand/](design/brand/README.md)      | Brand guide, assets, and design tokens                          |
| [docs/adr/](docs/adr/)                       | Architecture Decision Records                                   |
| [docs/guides/](docs/guides/)                 | Deploy guide and webhooks reference                             |

---

<p align="center">
  <sub>Built by <a href="https://github.com/rodacato">@rodacato</a> — an indie builder who'd rather self-host than subscribe.</sub>
</p>
