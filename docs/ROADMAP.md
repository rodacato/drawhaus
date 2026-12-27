# Drawhaus Roadmap

> The living map of this project: where it came from, where it is, and where it's going.
> Ask: "What are we working on?", "What's left?", "Did we ship X?", "What's next after this?"

---

**Intent**: an open-source whiteboard on your own server, where a person and their agents agree on something before it becomes code. The [vision](VISION.md) has the mission and the principles.

**Current work**: tracked on the maintainer's private board, the single source of truth for the backlog.

**Current focus**: agents that draw well and lose nothing on the way (see [What comes next](VISION.md#what-comes-next))

---

## Prioritization Principles

When two features compete, these are the tiebreaker:

1. **Use it before building around it.** No new phase starts until the previous one is in daily use. Features that aren't used don't get expanded.
2. **Core loop first.** Draw → discuss → build is the heartbeat, for people and for agents. Anything that strengthens this loop wins over anything that extends the platform.
3. **Self-hosted simplicity wins.** If a feature makes `docker compose up` harder or requires a new external service, it needs a very strong case.
4. **Dogfood over speculation.** Build what I actually need in my workflow. If I wouldn't use it this week, it goes to the backlog.
5. **One new thing at a time.** Don't adopt a new library, a new pattern, and a new integration in the same feature. Isolate risk.

---

## What's Been Built

Shipped and working in production. See [CHANGELOG.md](../CHANGELOG.md) for full version history.

| Area                | Capabilities                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Since |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Editor**          | Excalidraw engine, command palette, sticky notes, minimap, personal shape library, auto-save, thumbnails, object snapping, canvas settings (grid, background)                                                                                                                                                                                                                                                                                                                                         | v0.1  |
| **Collaboration**   | Concurrent multi-user editing (element-level merge, [ADR-022](adr/022-concurrent-editing-over-lock.md)), delta updates, real-time cursors + presence with selection and laser, viewport follow, raise hand signaling, threaded comments with resolve workflow, comment reactions, server-side merge with PostgreSQL transactions                                                                                                                                                                      | v0.1  |
| **Templates**       | 7 built-in templates, custom templates with workspace sharing, template picker, My Templates view, category filtering, usage tracking                                                                                                                                                                                                                                                                                                                                                                 | v0.9  |
| **Diagram as Code** | Mermaid + PlantUML live import → editable Excalidraw elements, live SVG preview, replace/append toggle, custom converters for 14+ diagram types                                                                                                                                                                                                                                                                                                                                                       | v0.9  |
| **Snapshots**       | Persistent snapshot system with auto-triggers, snapshot panel UI, preview modal, restore/rename, offline recovery, real-time sync, dashboard badges                                                                                                                                                                                                                                                                                                                                                   | v0.10 |
| **Workspaces**      | Multi-tenant spaces (admin/editor/viewer roles), member invites, workspace-scoped folders + diagrams, ownership transfer with bulk resource transfer                                                                                                                                                                                                                                                                                                                                                  | v0.7  |
| **Dashboard**       | Recent/Starred cross-workspace views, folders as content sections, grid/list toggle, starred diagrams, duplicate, inline rename, trash with restore for 30 days, workspace switcher                                                                                                                                                                                                                                                                                                                   | v0.4  |
| **Sharing**         | Share links with roles + expiration, guest access via tokens, read-only embeds (`/embed/:token`)                                                                                                                                                                                                                                                                                                                                                                                                      | v0.1  |
| **Images**          | Images placed on a board are kept on the server and show for everyone who can open it, also through share links and embeds ([ADR-035](adr/035-board-files-in-postgres.md))                                                                                                                                                                                                                                                                                                                            | v0.15 |
| **Export & Import** | PNG/SVG export, `.excalidraw` file import, Google Drive import                                                                                                                                                                                                                                                                                                                                                                                                                                        | v0.3  |
| **Google Drive**    | OAuth login + linking, Drive export, Drive import, auto-backup on save, scope upgrade flow                                                                                                                                                                                                                                                                                                                                                                                                            | v0.7  |
| **Auth**            | Register/login/logout, sessions, forgot password with email reset, Google OAuth, GitHub OAuth, identity linking by email, connected accounts management (link/unlink), account deletion with cascade, delete guard for workspace owners                                                                                                                                                                                                                                                               | v0.1  |
| **Admin**           | User management, metrics, registration toggle, invite via email (Resend), setup wizard (3-step), integration secrets (AES-256-GCM), maintenance mode                                                                                                                                                                                                                                                                                                                                                  | v0.3  |
| **Webhooks**        | HMAC-SHA256 signed delivery of `diagram.created` / `.updated` / `.deleted` / `.shared` and `template.created` to admin-registered endpoints, Postgres outbox with 3 attempts and exponential backoff, dead-letter log ([ADR-029](adr/029-webhook-outbox.md)), admin registration UI with write-only secrets, delivery log and a send-test action ([ADR-030](adr/030-write-only-webhook-secrets.md))                                                                                                   | v0.12 |
| **Security**        | Helmet headers, rate limiting (Redis-backed when available), audit logger, RBAC, cookie hardening, encrypted secrets in DB, socket handshake auth, open sockets closed when their session or share link is revoked                                                                                                                                                                                                                                                                                    | v0.8  |
| **UI & Branding**   | Dark/light theme, Ocean Ink brand (Looped d, local Sora/Inter/JetBrains Mono, brand tokens in the app, Pages brand guide), toast notifications, confirm dialogs, style guide, board sidebar with semantic groups                                                                                                                                                                                                                                                                                      | v0.6  |
| **Agents**          | MCP over HTTP at `/mcp` with `draw`, `edit`, `view`, `image`, `reply` and `find` ([ADR-033](adr/033-mcp-over-http-in-the-backend.md)), a [skill](../skills/drawhaus/SKILL.md) that says when to draw, Mermaid or nodes and edges laid out by the server, boards described in words including hand-made sketches, warnings about what is hard to read, answers to comments signed by the agent, boards as PNG and thumbnails without a browser ([ADR-034](adr/034-board-images-in-a-child-process.md)) | v0.15 |
| **Landing Page**    | Hero with real screenshots, "Why Drawhaus?" value props, 8-feature grid, FAQ, a self-host guide with deploy steps, automated Playwright screenshots                                                                                                                                                                                                                                                                                                                                                   | v0.9  |
| **Project site**    | One-page GitHub Pages site at `rodacato.github.io/drawhaus` — what it is, what it is not, and how to run it; screenshots copied from the app at build time so they cannot drift; published by `.github/workflows/site-pages.yml`                                                                                                                                                                                                                                                                      | v0.13 |
| **Public API**      | API key management (create/revoke), `/v1/` REST endpoints for diagrams (CRUD, and drawing from Mermaid or from nodes and edges), workspace-scoped auth, rate limiting, request logging, OpenAPI 3.1 spec + Redocly docs                                                                                                                                                                                                                                                                               | v0.11 |
| **Helpers**         | `@drawhaus/helpers` — shared element builders, dagre layout engine, arrow routing, element validator, merge utilities (mergeElements, mergeDelta, diffElements)                                                                                                                                                                                                                                                                                                                                       | v0.11 |
| **DevOps**          | Docker + Kamal deploy (backend + frontend), Docker Hub auth in CI, automated DB backups (7-day retention), health endpoint, `/api/version`, Redis adapter for horizontal scaling, shared Redis client for rate limiting + snapshot dedup, nginx frontend with immutable asset caching, node-pg-migrate versioned migrations                                                                                                                                                                           | v0.1  |
| **Testing**         | Playwright E2E suite in CI (permissions, CRUD, sharing, auth, visual regression, real-canvas collaboration), backend unit + integration tests (`node --test`), frontend tests (Vitest + jsdom), helpers tests, marketing screenshot automation                                                                                                                                                                                                                                                        | v0.8  |
| **Architecture**    | Clean Architecture (application/domain/infrastructure), Vite + React Router + Axios, composition root, `validate()` middleware, `withTransaction`, response interceptor                                                                                                                                                                                                                                                                                                                               | v0.5  |

---

## Backlog

Planned work — features, bugs, technical debt and open decisions — lives on the maintainer's private board ([unpivotal](https://github.com/rodacato/unpivotal)), the single source of truth for what's next. Features link their spec in [`specs/`](specs/). This file keeps the strategy: intent, principles, what has shipped, what we won't build, and why.

To propose a feature or report a bug, open an issue; it gets triaged into the board. Security issues follow [SECURITY.md](../SECURITY.md).

---

## Not Doing

Evaluated and decided against. Reasoning preserved for future reference. Never delete from this table — if revisited, update the reasoning.

| Feature                          | Why not                                                                                                             | Revisit if                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **E2EE**                         | Server needs element state for merge. Redundant when you own the server ([ADR-018](adr/018-skip-e2e-encryption.md)) | Multi-tenant hosting with untrusted tenants, or regulatory mandate |
| **Voice / Screenshare**          | WebRTC infra is complex to self-host. Users already have Meet/Discord/Slack                                         | Never — out of scope                                               |
| **Offline Mode**                 | Requires CRDT rewrite for offline conflict resolution. Server is always on your network                             | Mobile PWA priority, or CRDT adoption makes it trivial             |
| **SSO / SAML**                   | Enterprise complexity. Google + GitHub OAuth covers the need                                                        | Enterprise customers with budget                                   |
| **Library Marketplace**          | No community to serve. Discovery + moderation overhead for personal/small-team tool                                 | 100+ active users                                                  |
| **PDF / PPTX Export**            | PNG/SVG covers the need. Users paste SVG into presentation tools                                                    | Multiple user requests, or a lightweight library appears           |
| **Presentations (Slideshow)**    | Niche feature competing with actual presentation tools                                                              | Never — use Keynote/Slides                                         |
| **Reusable Component Libraries** | Excalidraw's built-in library covers basics. Custom libraries need management UI, versioning, sharing               | Template system proves insufficient                                |
| **Apple Sign-In**                | Painful implementation (key rotation, email relay, $99/yr). Google + GitHub + email sufficient                      | Never                                                              |

---

## Specs

Plans for work that is still open, plus the webhooks reference. The spec of a shipped feature is deleted; its record is the code, the ADRs and the [OpenAPI spec](api/v1/openapi.yaml).

| Spec                                                | Feature             | Status  |
| --------------------------------------------------- | ------------------- | ------- |
| [backup-all-to-drive](specs/backup-all-to-drive.md) | Backup all to Drive | backlog |
| [webhooks](specs/webhooks.md)                       | Webhooks            | shipped |
| [github-gist-export](specs/github-gist-export.md)   | GitHub Gist export  | backlog |

---

## Decision Log

Architectural decisions that shaped Drawhaus. Full ADRs in [`docs/adr/`](adr/).

| Decision                           | Chosen                                                                | Why                                                                                                                                                           | ADR                                                  |
| ---------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Personal tool, not a product       | Build for own needs                                                   | Replace $6/mo subscription, not compete                                                                                                                       | [001](adr/001-personal-tool-scope.md)                |
| Clean Architecture                 | application/domain/infrastructure layers                              | Enforce boundaries, testable use cases                                                                                                                        | [002](adr/002-clean-architecture.md)                 |
| Vite SPA over Next.js              | No feature requires SSR                                               | Simpler deployment, static hosting                                                                                                                            | [003](adr/003-vite-spa-over-nextjs.md)               |
| Kamal deployment                   | Docker + Kamal                                                        | Zero-downtime deploys on single VPS                                                                                                                           | [004](adr/004-kamal-deployment.md)                   |
| Self-hosted frontend               | nginx serving Vite build                                              | Same parent domain for cookies                                                                                                                                | [005](adr/005-self-hosted-frontend.md)               |
| Concurrent editing over lock       | Element-level merge + `SELECT ... FOR UPDATE`                         | Elements have `id` + `version`; merge is deterministic; CRDTs deferred                                                                                        | [022](adr/022-concurrent-editing-over-lock.md)       |
| Socket protocol design             | Socket.IO + msgpack + Redis adapter                                   | Room model, rate limits, volatile cursors                                                                                                                     | [007](adr/007-socket-protocol-design.md)             |
| Full JSONB snapshots               | Store complete element array per snapshot                             | Simpler than event-sourced diffs; storage is cheap                                                                                                            | [009](adr/009-full-jsonb-snapshots.md)               |
| Workspaces over per-diagram collab | Workspace-level access                                                | Separate clients cleanly, share all diagrams at once                                                                                                          | [010](adr/010-workspaces-over-per-diagram-collab.md) |
| API namespace separation           | `/api/` internal, `/v1/` public                                       | Different auth, rate limits, and versioning guarantees                                                                                                        | [011](adr/011-api-namespace-separation.md)           |
| API keys: hybrid env + DB          | Infra secrets in env, feature secrets encrypted in DB                 | Admin UI config without server access                                                                                                                         | [012](adr/012-api-key-hybrid-storage.md)             |
| MCP over HTTP in the backend       | The backend serves MCP; the stdio package is deleted                  | Nothing to install or publish; agents send meaning and the server does the layout                                                                             | [033](adr/033-mcp-over-http-in-the-backend.md)       |
| Board images in a child process    | Excalidraw's own exporter on the server, without a browser            | Drawings of agents have a thumbnail, agents see the board, and a hostile board cannot stop the server ([ADR-034](adr/034-board-images-in-a-child-process.md)) |
| Files of a board in Postgres       | A table with the images of each board, apart from its scene           | They follow the board in backups, copies and deletion, with nothing else to run ([ADR-035](adr/035-board-files-in-postgres.md))                               |
| Deleted diagrams in a trash        | A date on the diagram, and 30 days to restore it                      | A deletion can be undone with history, comments, images and links ([ADR-036](adr/036-diagram-trash.md))                                                       |
| Merged REST save for open boards   | `POST /api/diagrams/:id/scene`, the same merge as the socket          | A board without a connection never erases what others saved ([ADR-037](adr/037-merged-rest-save.md))                                                          |
| Unsaved work in the browser        | Only the elements the server lacks, per person and board              | A reload or a lost network never costs work, and nothing is offered twice ([ADR-038](adr/038-unsaved-copy-in-the-browser.md))                                 |
| Diagram as Code: import only       | Live Import panel, no bidirectional export                            | Canvas → text is lossy; keeps scope manageable                                                                                                                | [014](adr/014-diagram-as-code-import-only.md)        |
| PlantUML: custom converter         | Editable elements, not static SVG                                     | Users can move/style/edit imported elements                                                                                                                   | [015](adr/015-custom-plantuml-converter.md)          |
| Monorepo structure                 | npm workspaces (frontend, backend, helpers, converters, e2e)          | Shared types, single CI, atomic changes                                                                                                                       | [016](adr/016-monorepo-structure.md)                 |
| No CSRF tokens                     | SameSite=Lax + CORS origin lock + httpOnly cookies                    | SPA architecture already mitigates CSRF                                                                                                                       | [017](adr/017-no-csrf-tokens.md)                     |
| Skip E2EE                          | Self-hosted = you own the data                                        | Breaks collab merge logic; redundant                                                                                                                          | [018](adr/018-skip-e2e-encryption.md)                |
| Versioned migrations               | `node-pg-migrate` over inline DDL                                     | Schema changes tracked as versioned files                                                                                                                     | [019](adr/019-versioned-migrations.md)               |
| Redis as shared state              | Rate-limit + snapshot dedup via Redis                                 | In-memory fallback preserves single-instance simplicity                                                                                                       | [021](adr/021-redis-shared-state.md)                 |
| Sentry for error monitoring        | `@sentry/node` (backend) + `@sentry/react` + source maps (frontend)   | One vendor for both runtimes, free tier covers our volume, replaces Honeybadger                                                                               | [023](adr/023-sentry-error-monitoring.md)            |
| Vitest + jsdom for frontend tests  | Vite-native runner; backend stays on `tsx --test`                     | Unlocks DOM testing (components, hooks, contexts); fixes `mock.module()` for CJS modules                                                                      | [024](adr/024-vitest-for-frontend-tests.md)          |
| Diagram content write path         | First scene is the only write target; `diagrams.elements` is a mirror | REST/v1/MCP updates were lost once a board had been opened; one transaction keeps both in step                                                                | [025](adr/025-first-scene-single-write-path.md)      |
| Scene revisions                    | A counter only replaces bump; stale saves are refused, not merged     | A save or delta computed before a restore or API write must not put back what it removed                                                                      | [026](adr/026-scene-revisions.md)                    |
| Realtime notifications             | One `RealtimeNotifier` port, Socket.IO adapter; no event bus          | Writes that skip the room must reach open boards; `IoHolder` leaked socket types into routes                                                                  | [027](adr/027-realtime-notifier-port.md)             |
| Acknowledged saves                 | `save-scene` answers on a Socket.IO ack with a timeout                | Saves reported success on emit, refusals hung the badge, and failures rode `room-error`                                                                       | [028](adr/028-save-acknowledgement.md)               |
| Webhook delivery                   | Postgres outbox drained by a poller; `FOR UPDATE SKIP LOCKED`         | Redis is optional, so a Redis queue would half-work; the same table is the dead-letter log                                                                    | [029](adr/029-webhook-outbox.md)                     |
| Webhook secrets                    | Returned at creation and regeneration only; never readable            | Encryption makes a reveal possible, so refusing one has to be deliberate; test event is synchronous                                                           | [030](adr/030-write-only-webhook-secrets.md)         |
| Socket handshake auth              | `io.use` admits a session or share token; joins still authorize       | No anonymous socket reaches a handler; room roles stay decided at join; old guest tabs must reload                                                            | [031](adr/031-socket-handshake-auth.md)              |
| Closing sockets on revoke          | Access rooms per credential (hashed); `accessRevoked` on the notifier | Logout, disable and link revoke left open tabs editing; rooms reach every instance through Redis                                                              | [032](adr/032-close-sockets-on-revoke.md)            |

Other decisions not warranting a full ADR:

| Decision                                   | Chosen                                     | Why                                                                                        |
| ------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Axios over fetch                           | Interceptors, base URL, `withCredentials`  | Cleaner error handling across the app                                                      |
| No global state library                    | AuthContext + local state                  | App has no complex global state needs                                                      |
| Resend for email                           | Simple API, good DX                        | Transactional email for invites + password reset                                           |
| Setup wizard over manual .env              | Wizard for feature config, env for infra   | Reduces deploy friction; validates credentials before saving                               |
| Tags per-user, not per-workspace           | Personal organization                      | Industry standard; tags are a personal view, not shared state                              |
| Lazy personal workspace                    | Created the first time somebody needs it   | Every board and folder is in a workspace, by default this one; one per person              |
| Landing page: badges over comparison table | Friendly "plus" framing                    | Avoid adversarial positioning against Excalidraw (same engine)                             |
| Excalidraw `next` build, exact version     | Snapshot of upstream master, moved by hand | Stable has had no release with sticky notes or the minimap; back to stable when 0.19 ships |
| Screenshots: automated Playwright          | Regenerable on UI changes                  | Prevents stale marketing assets                                                            |
| Gist auth: per-user PAT, not OAuth         | Simpler, no GitHub OAuth app needed        | User manages their own token; encrypted with existing ENCRYPTION_KEY                       |

---

## Sizing Key

| Size | Meaning                   |
| ---- | ------------------------- |
| S    | Single PR, single layer   |
| M    | May touch multiple layers |
| L    | New subsystem             |

---

_Last updated: 2026-12-25_
