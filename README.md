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
(Docker Compose, Dev Container, bare metal), enabling social login, a first-run check, and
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

## Project Structure

```
drawhaus/
├── apps/
│   ├── frontend/          # React + Vite + Excalidraw SPA
│   │   ├── src/
│   │   │   ├── api/       # Axios API clients (auth, diagrams, admin, etc.)
│   │   │   ├── components/ # Reusable UI components
│   │   │   ├── contexts/  # React contexts (Auth, Theme)
│   │   │   ├── hooks/     # Custom hooks (useAuth, useCollaboration)
│   │   │   ├── layouts/   # Route layouts (Protected, Admin, Auth)
│   │   │   ├── pages/     # Page components
│   │   │   └── lib/       # Utilities, types, collaboration logic
│   │   └── vite.config.ts
│   └── backend/           # Express + Socket.IO + PostgreSQL (Clean Architecture)
│       └── src/
│           ├── application/    # Use cases (business logic, one file per action)
│           ├── domain/         # Domain entities and interfaces
│           └── infrastructure/ # Routes, repos, services, socket handlers
│               ├── http/       # Express routes + middleware
│               ├── repositories/ # PostgreSQL data access
│               ├── services/   # External services (email, backup, encryption)
│               └── socket/     # Socket.IO event handlers
├── packages/
│   ├── board-image/             # Boards as PNG on the server, without a browser
│   ├── helpers/                 # @drawhaus/helpers — element builders, layout, validator
│   ├── plantuml-to-excalidraw/  # PlantUML parser and converter
│   └── mermaid-to-excalidraw/   # Mermaid parser and converter
├── e2e/               # Playwright end-to-end tests
├── config/            # Kamal deployment configs
├── design/            # Pencil designs; brand/ holds the brand guide and sources
├── docs/              # Vision, roadmap, specs, ADRs, guides
└── docker-compose.yml # Local dev orchestration
```

---

## Tech Stack

| Layer      | Technology                                    |
| ---------- | --------------------------------------------- |
| Frontend   | React 19 + Vite + React Router + Tailwind CSS |
| Editor     | Excalidraw                                    |
| Backend    | Express + Socket.IO + Zod                     |
| Database   | PostgreSQL 16                                 |
| Email      | Resend (transactional)                        |
| Deployment | Kamal (backend + frontend)                    |
| CI         | GitHub Actions                                |
| Monitoring | Sentry                                        |

---

## Deployment

Drawhaus is fully self-hosted — both frontend and backend deploy to your server via **Kamal**:

- **Frontend** — Nginx container serving the static SPA (deployed via Kamal)
- **Backend** — Express + Socket.IO container (deployed via Kamal)
- **Database** — PostgreSQL on the same server (managed as a Kamal accessory)

### Architecture

```
       yourdomain.com         api.yourdomain.com
              │                       │
              ▼                       ▼
        ┌───────────────────────────────────┐
        │          Kamal Proxy              │
        │    (routes by host header)        │
        └──────┬──────────────┬─────────────┘
               │              │
          Nginx (SPA)    Express + Socket.IO
          :80                 :4000
                              │
                          PostgreSQL
```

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

### Deploying

Deploys run only in GitHub Actions, and `master` is the only source of what ships. Provisioning the server, the `production` environment's secrets and variables, the first `setup`, promoting `master` to `production`, hotfixes and day-to-day Kamal commands are in the [deploy runbook](docs/guides/kamal-deploy.md).

## API Overview

### Health & Status

| Method | Endpoint           | Description                                                                                                                                                                  |
| ------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/health`          | Health check (DB status, uptime)                                                                                                                                             |
| `GET`  | `/api/version`     | App version, commit, deploy date                                                                                                                                             |
| `GET`  | `/api/site/status` | Site status (maintenance, instance name)                                                                                                                                     |
| `GET`  | `/metrics`         | Prometheus metrics (default + HTTP histogram + active collaborators). Opt-in (`METRICS_ENABLED`), bearer-token gated (`METRICS_TOKEN`) — see [Observability](#observability) |

While maintenance mode is on, `/api`, `/v1` and `/mcp` answer `503` with a `Retry-After` header. Health checks, signing in to an existing account and the requests of an admin's session still work. An API key does not, not even one of an admin. A request with an ended session gets a `401`, so an admin knows to sign in again.

### Auth

| Method   | Endpoint                    | Description                           |
| -------- | --------------------------- | ------------------------------------- |
| `GET`    | `/api/auth/setup-status`    | Check if initial setup is needed      |
| `POST`   | `/api/auth/register`        | Create account                        |
| `POST`   | `/api/auth/login`           | Sign in                               |
| `POST`   | `/api/auth/logout`          | Sign out                              |
| `GET`    | `/api/auth/me`              | Current user                          |
| `PATCH`  | `/api/auth/me`              | Update profile (name, email)          |
| `POST`   | `/api/auth/change-password` | Change password                       |
| `POST`   | `/api/auth/forgot-password` | Request password reset                |
| `POST`   | `/api/auth/reset-password`  | Reset password with token             |
| `DELETE` | `/api/auth/account`         | Delete account                        |
| `GET`    | `/api/auth/google`          | Google OAuth login                    |
| `GET`    | `/api/auth/google/callback` | Google OAuth callback                 |
| `GET`    | `/api/auth/github`          | GitHub OAuth login                    |
| `GET`    | `/api/auth/github/callback` | GitHub OAuth callback                 |
| `GET`    | `/api/auth/link/google`     | Link Google account (requires auth)   |
| `GET`    | `/api/auth/link/github`     | Link GitHub account (requires auth)   |
| `DELETE` | `/api/auth/link/:provider`  | Unlink OAuth provider (requires auth) |

> A wrong password in `change-password` or `account` answers `403`. A `401` always means that there is no valid session, or that the sign-in failed.
>
> The only active admin cannot delete their account (`409`) while other users exist: somebody else has to be an admin first.

### Setup

| Method | Endpoint                       | Description                          |
| ------ | ------------------------------ | ------------------------------------ |
| `GET`  | `/api/setup/status`            | Current setup step (1–3 or complete) |
| `POST` | `/api/setup/step-2`            | Set instance name and registration   |
| `POST` | `/api/setup/skip-integrations` | Skip integration setup               |
| `POST` | `/api/setup/complete`          | Mark setup as complete               |

> The first account becomes the admin and completes the setup, whether it is created by email, Google or GitHub. `npm run db:seed` leaves the setup completed too.

### Diagrams

| Method   | Endpoint                      | Description                                                          |
| -------- | ----------------------------- | -------------------------------------------------------------------- |
| `GET`    | `/api/diagrams`               | List diagrams (filter by folder/workspace)                           |
| `GET`    | `/api/diagrams/search`        | Search by title and by the text on a board                           |
| `POST`   | `/api/diagrams`               | Create diagram (default: personal space)                             |
| `GET`    | `/api/diagrams/:id`           | Get diagram                                                          |
| `PATCH`  | `/api/diagrams/:id`           | Update diagram                                                       |
| `POST`   | `/api/diagrams/:id/scene`     | Merge a save from an open board                                      |
| `DELETE` | `/api/diagrams/:id`           | Move diagram to the trash                                            |
| `PUT`    | `/api/diagrams/:id/thumbnail` | Update thumbnail                                                     |
| `POST`   | `/api/diagrams/:id/move`      | Move to a folder or a workspace; share links of who loses access end |
| `PATCH`  | `/api/diagrams/:id/star`      | Star or unstar it, only for yourself                                 |
| `POST`   | `/api/diagrams/:id/duplicate` | Duplicate diagram                                                    |

### Comments

| Method   | Endpoint                                       | Description          |
| -------- | ---------------------------------------------- | -------------------- |
| `GET`    | `/api/diagrams/:id/comments`                   | List comment threads |
| `POST`   | `/api/diagrams/:id/comments`                   | Create comment       |
| `POST`   | `/api/diagrams/:id/comments/:threadId/replies` | Reply to thread      |
| `PATCH`  | `/api/diagrams/:id/comments/:threadId/resolve` | Resolve/unresolve    |
| `DELETE` | `/api/diagrams/:id/comments/:threadId`         | Delete thread        |
| `POST`   | `/api/diagrams/:id/comments/:threadId/like`    | Toggle like          |

### Folders

| Method   | Endpoint           | Description                                         |
| -------- | ------------------ | --------------------------------------------------- |
| `GET`    | `/api/folders`     | List folders                                        |
| `POST`   | `/api/folders`     | Create folder                                       |
| `PATCH`  | `/api/folders/:id` | Rename folder (who made it, while in its workspace) |
| `DELETE` | `/api/folders/:id` | Delete folder (who made it, while in its workspace) |

### Trash

| Method   | Endpoint                 | Description                                    |
| -------- | ------------------------ | ---------------------------------------------- |
| `GET`    | `/api/trash`             | List the deleted diagrams that you can restore |
| `POST`   | `/api/trash/:id/restore` | Restore a diagram                              |
| `DELETE` | `/api/trash/:id`         | Delete it for good                             |

### Library

| Method | Endpoint       | Description                                               |
| ------ | -------------- | --------------------------------------------------------- |
| `GET`  | `/api/library` | Get the shapes that you keep in the library of the editor |
| `PUT`  | `/api/library` | Replace them                                              |

### Tags

| Method   | Endpoint                 | Description             |
| -------- | ------------------------ | ----------------------- |
| `GET`    | `/api/tags`              | List tags               |
| `POST`   | `/api/tags`              | Create tag              |
| `PATCH`  | `/api/tags/:id`          | Update tag              |
| `DELETE` | `/api/tags/:id`          | Delete tag              |
| `POST`   | `/api/tags/:id/assign`   | Assign tag to diagram   |
| `POST`   | `/api/tags/:id/unassign` | Remove tag from diagram |

> Creating or renaming a tag to a name that you already use answers `409`.

### Workspaces

| Method   | Endpoint                                 | Description                                                                                                                                   |
| -------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/workspaces`                        | List workspaces                                                                                                                               |
| `POST`   | `/api/workspaces`                        | Create workspace                                                                                                                              |
| `GET`    | `/api/workspaces/:id`                    | Get workspace                                                                                                                                 |
| `PATCH`  | `/api/workspaces/:id`                    | Update workspace                                                                                                                              |
| `DELETE` | `/api/workspaces/:id`                    | Delete workspace                                                                                                                              |
| `POST`   | `/api/workspaces/:id/invite`             | Invite member; the invitation ends if who made it stops being an admin                                                                        |
| `PATCH`  | `/api/workspaces/:id/members/:userId`    | Update member role; a lower one ends their pending invitations, and makes the editor links of a new viewer read-only                          |
| `DELETE` | `/api/workspaces/:id/members/:userId`    | Remove member, or leave: their diagrams, folders and templates pass to the workspace owner, and their share links and pending invitations end |
| `POST`   | `/api/workspaces/:id/transfer-ownership` | Transfer workspace ownership to admin member, with its owner's diagrams and templates if asked, all or none                                   |
| `GET`    | `/api/workspaces/owned-shared`           | List owned workspaces with other members                                                                                                      |

### Share

| Method   | Endpoint                      | Description                                  |
| -------- | ----------------------------- | -------------------------------------------- |
| `POST`   | `/api/share/:diagramId`       | Create share link                            |
| `GET`    | `/api/share/:diagramId/links` | List share links (owner: all; editor: own)   |
| `GET`    | `/api/share/link/:token`      | Resolve share link                           |
| `DELETE` | `/api/share/link/:token`      | Revoke share link (creator or diagram owner) |

### Board images

| Method | Endpoint                                      | Description                                     |
| ------ | --------------------------------------------- | ----------------------------------------------- |
| `GET`  | `/api/board-files/diagram/:diagramId/:fileId` | An image of a board, for its members            |
| `PUT`  | `/api/board-files/diagram/:diagramId/:fileId` | Save an image of a board; the body is the image |
| `GET`  | `/api/board-files/shared/:token/:fileId`      | The same, for whoever has a share link          |
| `PUT`  | `/api/board-files/shared/:token/:fileId`      | The same, with a link that can edit             |

### Templates

| Method   | Endpoint                            | Description                                                                    |
| -------- | ----------------------------------- | ------------------------------------------------------------------------------ |
| `GET`    | `/api/templates`                    | List your templates, plus a workspace's with `?workspaceId=` (members only)    |
| `GET`    | `/api/templates/:id`                | Get a template you created or one in a workspace you belong to (404 otherwise) |
| `POST`   | `/api/templates`                    | Create custom template from current canvas                                     |
| `POST`   | `/api/templates/:id/use`            | Create a new diagram from a template you can read (default: personal space)    |
| `PATCH`  | `/api/templates/:id`                | Update custom template (title, description, category)                          |
| `DELETE` | `/api/templates/:id`                | Delete custom template                                                         |
| `POST`   | `/api/templates/transfer-ownership` | Bulk transfer template ownership, all or none                                  |

### Snapshots

| Method   | Endpoint                                          | Description                                                           |
| -------- | ------------------------------------------------- | --------------------------------------------------------------------- |
| `GET`    | `/api/diagrams/:id/snapshots`                     | List snapshots (metadata only)                                        |
| `POST`   | `/api/diagrams/:id/snapshots`                     | Create snapshot of the scene, or of the `elements` sent (edit access) |
| `GET`    | `/api/diagrams/:id/snapshots/:snapshotId`         | Get full snapshot (with elements)                                     |
| `POST`   | `/api/diagrams/:id/snapshots/:snapshotId/restore` | Restore snapshot (creates pre-restore backup)                         |
| `PATCH`  | `/api/diagrams/:id/snapshots/:snapshotId`         | Rename snapshot                                                       |
| `DELETE` | `/api/diagrams/:id/snapshots/:snapshotId`         | Delete snapshot                                                       |

### Diagrams — Transfer

| Method | Endpoint                           | Description                                                                   |
| ------ | ---------------------------------- | ----------------------------------------------------------------------------- |
| `POST` | `/api/diagrams/transfer-ownership` | Bulk transfer diagram ownership, all or none (409 when one changed meanwhile) |

### Drive

| Method | Endpoint                   | Description             |
| ------ | -------------------------- | ----------------------- |
| `GET`  | `/api/drive/status`        | Drive connection status |
| `POST` | `/api/drive/export`        | Export diagram to Drive |
| `POST` | `/api/drive/import`        | Import to a workspace   |
| `POST` | `/api/drive/backup/toggle` | Toggle auto-backup      |
| `POST` | `/api/drive/disconnect`    | Disconnect Drive        |

### Admin

| Method   | Endpoint                     | Description                    |
| -------- | ---------------------------- | ------------------------------ |
| `GET`    | `/api/admin/metrics`         | Instance metrics               |
| `GET`    | `/api/admin/users`           | List all users                 |
| `PATCH`  | `/api/admin/users/:id`       | Update user (role, status)     |
| `DELETE` | `/api/admin/users/:id`       | Delete user                    |
| `GET`    | `/api/admin/settings`        | Get site settings              |
| `PATCH`  | `/api/admin/settings`        | Update site settings           |
| `POST`   | `/api/admin/invite`          | Send invite email              |
| `GET`    | `/api/admin/invitations`     | List pending invitations       |
| `GET`    | `/api/admin/integrations`    | Get integration secrets status |
| `PATCH`  | `/api/admin/integrations`    | Update integration secrets     |
| `GET`    | `/api/admin/backups`         | List database backups          |
| `POST`   | `/api/admin/backups/trigger` | Trigger manual backup          |

### Webhooks (Admin)

Registration requires `ENCRYPTION_KEY`; without it `GET /api/admin/webhooks` reports
`encryptionEnabled: false` and the mutating endpoints answer 400. The signing secret is generated
server-side and returned only by the create and regenerate endpoints — it is never readable again.

| Method   | Endpoint                             | Description                                  |
| -------- | ------------------------------------ | -------------------------------------------- |
| `GET`    | `/api/admin/webhooks`                | List webhooks + selectable events            |
| `POST`   | `/api/admin/webhooks`                | Register a webhook, returns the secret once  |
| `PATCH`  | `/api/admin/webhooks/:id`            | Update url, description, events or active    |
| `DELETE` | `/api/admin/webhooks/:id`            | Delete a webhook and its delivery log        |
| `POST`   | `/api/admin/webhooks/:id/secret`     | Regenerate the signing secret, returned once |
| `GET`    | `/api/admin/webhooks/:id/deliveries` | Delivery / dead-letter log (`?limit=`)       |
| `POST`   | `/api/admin/webhooks/:id/test`       | Send a signed `webhook.test` event now       |

### API Keys

| Method   | Endpoint            | Description                    |
| -------- | ------------------- | ------------------------------ |
| `GET`    | `/api/api-keys`     | List API keys for current user |
| `POST`   | `/api/api-keys`     | Create a new API key           |
| `DELETE` | `/api/api-keys/:id` | Revoke an API key              |

### Public API `/v1/`

All `/v1/` endpoints (except health) require `Authorization: Bearer dhk_...` and `X-Drawhaus-Client` headers. Operations are scoped to the API key's workspace.

| Method   | Endpoint                 | Auth    | Description                                |
| -------- | ------------------------ | ------- | ------------------------------------------ |
| `GET`    | `/v1/health`             | None    | Health check (DB connectivity)             |
| `POST`   | `/v1/draw`               | API Key | Draw from Mermaid, or from nodes and edges |
| `POST`   | `/v1/diagrams`           | API Key | Create a diagram                           |
| `GET`    | `/v1/diagrams`           | API Key | List diagrams (paginated)                  |
| `GET`    | `/v1/diagrams/:id`       | API Key | Get diagram with scene data                |
| `GET`    | `/v1/diagrams/:id/image` | API Key | The board as a PNG                         |
| `PATCH`  | `/v1/diagrams/:id`       | API Key | Update diagram                             |
| `DELETE` | `/v1/diagrams/:id`       | API Key | Move diagram to the trash                  |

### Connect an agent (MCP)

The backend serves MCP over HTTP at `/mcp`, with the same API keys as `/v1/`. Create a key in **Settings → API Keys**, then:

```bash
# Claude Code
claude mcp add --transport http drawhaus https://api.example.com/mcp \
  --header "Authorization: Bearer $DRAWHAUS_API_KEY"

# Codex reads the key from the variable each time it runs
codex mcp add drawhaus --url https://api.example.com/mcp \
  --bearer-token-env-var DRAWHAUS_API_KEY
```

| Method | Endpoint | Auth    | Description                                  |
| ------ | -------- | ------- | -------------------------------------------- |
| `POST` | `/mcp`   | API Key | MCP (streamable HTTP, stateless, JSON reply) |

| Tool    | What it does                                                                                                                                                                                                                                                                     |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draw`  | Draws from Mermaid, or from nodes and edges, and returns the URL. With `diagramId` it redraws that board; the previous content stays in its version history. The answer names what came out hard to read: shapes that overlap, text that does not fit and arrows through a shape |
| `edit`  | Adds, changes or removes shapes and connections by id. Everything else stays where it is, also what a person drew or moved. It also names what is hard to read around what changed                                                                                               |
| `view`  | Describes a board in words, also what a person drew by hand. An arrow or a text that is near something but not attached to it is marked as a guess. It also lists the open comments, with the shape each one is about                                                            |
| `image` | Returns a picture of the board, so the agent can check how it looks                                                                                                                                                                                                              |
| `reply` | Answers a comment on the board, signed with the name of the API key. Only a person resolves a comment                                                                                                                                                                            |
| `find`  | Finds diagrams of the workspace by title or by the text on them                                                                                                                                                                                                                  |

There is no tool to delete, on purpose.

To keep a picture in a repository, download it from the API:

```bash
curl https://api.example.com/v1/diagrams/$DIAGRAM_ID/image -o docs/login.png \
  -H "Authorization: Bearer $DRAWHAUS_API_KEY" -H "X-Drawhaus-Client: curl"
```

**Teach the agent when to draw.** [`skills/drawhaus`](skills/drawhaus/SKILL.md) is an optional skill: it tells the agent to draw when you ask how something works across several parts or what a fix changes, to keep it to one simple idea, and to answer in words for the rest. From a clone of this repo:

```bash
# Claude Code, for all your projects
mkdir -p ~/.claude/skills && cp -R skills/drawhaus ~/.claude/skills/
```

For another agent that reads `SKILL.md` files, copy the folder to where it keeps its skills. Agents without the skill still get a short version from the MCP server.

---

## Routes

| Path                       | Access        | Description                                        |
| -------------------------- | ------------- | -------------------------------------------------- |
| `/`                        | Public        | Landing page (redirects to dashboard if logged in) |
| `/setup`                   | Public        | First-time admin creation                          |
| `/login`                   | Public        | Sign in                                            |
| `/register`                | Public        | Create account                                     |
| `/forgot-password`         | Public        | Request password reset                             |
| `/reset-password/:token`   | Public        | Set new password                                   |
| `/invite/:token`           | Public        | Site invite link; opens registration               |
| `/workspace-invite/:token` | Public        | Workspace invitation; log in to accept             |
| `/privacy`, `/terms`       | Public        | Privacy policy and terms of service                |
| `/self-host`               | Public        | Self-hosting guide                                 |
| `/dashboard`               | Authenticated | Diagram list with folders                          |
| `/board/:id`               | Authenticated | Excalidraw editor                                  |
| `/settings`                | Authenticated | Profile, security, preferences                     |
| `/admin`                   | Admin only    | User management, metrics, invites                  |
| `/share/:token`            | Public        | Join session via share link                        |
| `/embed/:token`            | Public        | Read-only embed view                               |

Only the Authenticated routes send a signed-out visitor, or a request that answers 401, to `/login`.
A 401 on a public route is left to that page.

---

## Testing

### Unit & Integration Tests

```bash
npm test --workspace=backend
```

These run without a database, over in-memory fakes.

### PostgreSQL Tests

```bash
npm run test:pg --workspace=backend
```

Runs the `src/__tests__/postgres/*.pg-test.ts` suite against the database in `DATABASE_URL`, defaulting to `postgres://drawhaus:drawhaus@db:5432/drawhaus_test` (the devcontainer's Postgres). The run refuses any database whose name does not end in `_test`, creates it if missing, rebuilds its schema from the migrations, and truncates every table between tests. The backup tests need `pg_dump` and `psql` of the server's major version (16), and fail without them; set `PG_BIN_PATH` when they are not on the `PATH`. They also create and drop a role and a second database, so the user must be a superuser.

### End-to-End Tests (Playwright)

In CI, every PR and push to `master` runs only the `@smoke` subset (`e2e/tests/smoke/`), after the
`validate` job. The full suite is `ci-e2e.yml`: nightly at 08:00 UTC, on every push to a
`release/*` branch and on demand (Actions → E2E Full → Run workflow). It is not a required check;
read it before tagging a release. Locally it starts its own
backend (port 4000) and frontend (port 5173) and needs PostgreSQL with a disposable database whose
name ends in `_e2e` or `_test`, because the schema is wiped on every run:

```bash
psql -h db -U drawhaus -d postgres -c "CREATE DATABASE drawhaus_e2e"  # once; the default DATABASE_URL
cd e2e
npx playwright install chromium   # once; system libraries: sudo npx playwright install-deps chromium
npm test                          # or a single test: npx playwright test -g "survives a reload"
```

Ports 4000 and 5173 must be free: the suite never attaches to a server it did not start unless
`E2E_REUSE_SERVER=1`. See [`e2e/README.md`](e2e/README.md) for the fixtures, the canvas tests and
the `test.fixme` tests pinned to known product bugs.

---

## Contributing

1. Fork the repo and create a feature branch
2. Make changes — keep PRs small and focused
3. Run `npm run lint && npm run typecheck` before pushing
4. Run `npm test --workspace=backend` to verify backend tests pass
5. Open a PR against `master`

CI runs automatically on every PR (lint, typecheck, frontend, backend and package tests, then the
Playwright E2E suite).

---

## Documentation

| Document                                 | Description                                                     |
| ---------------------------------------- | --------------------------------------------------------------- |
| [GETTING_STARTED.md](GETTING_STARTED.md) | Run Drawhaus locally — all paths, social login, troubleshooting |
| [CHANGELOG.md](CHANGELOG.md)             | Full version history                                            |
| [docs/ROADMAP.md](docs/ROADMAP.md)       | Strategy, shipped capabilities, decision log                    |
| [docs/VISION.md](docs/VISION.md)         | Mission, principles and what comes next                         |
| [docs/WORKFLOW.md](docs/WORKFLOW.md)     | AI-assisted build cycle and conventions                         |
| [design/brand/](design/brand/README.md)  | Brand guide, assets, and design tokens                          |
| [docs/adr/](docs/adr/)                   | Architecture Decision Records                                   |
| [docs/specs/](docs/specs/)               | Feature implementation specs                                    |
| [docs/guides/](docs/guides/)             | Deploy and release guides                                       |

---

<p align="center">
  <sub>Built by <a href="https://github.com/rodacato">@rodacato</a> — an indie builder who'd rather self-host than subscribe.</sub>
</p>
