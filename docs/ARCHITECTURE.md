# Architecture

> How the parts of Drawhaus fit together, and the rules that the code does not state by itself.
> The reasons are in the [ADRs](adr/), the socket events in [SOCKET_PROTOCOL.md](SOCKET_PROTOCOL.md),
> and deployment in the [Kamal guide](guides/kamal-deploy.md).

## System Overview

```
[Browser: React SPA with Excalidraw]      [Agents and API clients]
        │                │                          │
   REST /api/*      Socket.IO                 /v1/* and /mcp
  (session cookie)  (cookie or share token)     (API key)
        └────────────────┼──────────────────────────┘
                         ▼
            [Backend: Express + Socket.IO]
                 │                 │
                 ▼                 ▼
           [PostgreSQL]    [Redis, optional]
```

Every entry point shares the same use cases and domain. MCP has no sessions: each request carries its key and nothing stays in memory ([ADR-033](adr/033-mcp-over-http-in-the-backend.md)).

## Layers

The backend (`apps/backend/src/`) follows Clean Architecture ([ADR-002](adr/002-clean-architecture.md)). Dependencies point inward only:

| Layer             | Holds                                                          | Never holds            |
| ----------------- | -------------------------------------------------------------- | ---------------------- |
| `domain/`         | Entities, policies, errors, and the ports the use cases need   | Framework imports      |
| `application/`    | Use cases: authorization, business rules, orchestration        | HTTP, SQL or Socket.IO |
| `infrastructure/` | Routes, socket handlers, PostgreSQL repositories, services     | Business rules         |
| `composition/`    | The manual wiring of all of it at startup, without a container | Anything else          |

There are no bounded contexts, event bus or event sourcing, on purpose: features share one database and use each other's ports.

## Access

| Scope      | Roles                                |
| ---------- | ------------------------------------ |
| System     | `user`, `admin`                      |
| Workspace  | `owner`, `admin`, `editor`, `viewer` |
| Share link | `editor`, `viewer`                   |

The role of a person on a diagram is the first of these that applies:

1. They own the diagram.
2. They have a role on that diagram (`diagram_members`).
3. They have a role in its workspace. A workspace `admin` is an `editor` on its diagrams.

Someone without access gets a 404, not a 403, so the answer does not say that the diagram exists. A share link gives its own role to a guest.

Sign-in uses session cookies (`HttpOnly`, `SameSite=Lax`), and there are no CSRF tokens ([ADR-017](adr/017-no-csrf-tokens.md)). A socket needs a session or a share token to connect, and each join decides the role again ([ADR-031](adr/031-socket-handshake-auth.md)). Revoking a credential closes its open sockets ([ADR-032](adr/032-close-sockets-on-revoke.md)).

## Real-time Collaboration

There are no locks ([ADR-022](adr/022-concurrent-editing-over-lock.md)). Each element has an `id` and a `version`, clients send only what changed, and the higher version wins. The server merges each save inside a transaction that locks the row. When two people edit the same element at once, one of them overwrites the other. CRDTs are deferred until there is demand for more than 10 people on one board.

These invariants are easy to break:

- The first scene is the only place where the content of a diagram is written; `diagrams.elements` is a mirror ([ADR-025](adr/025-first-scene-single-write-path.md)).
- A write that replaces a scene raises its revision, and saves made before it are refused ([ADR-026](adr/026-scene-revisions.md)).
- A write that does not go through the room tells open boards through `RealtimeNotifier` ([ADR-027](adr/027-realtime-notifier-port.md)).
- A board without a socket saves over REST with the same merge ([ADR-037](adr/037-merged-rest-save.md)).

## Shared Packages

- **`@drawhaus/helpers`**: element builders, layout, merge, validation, and the description of a board in words. The backend, the frontend and the converters use it.
- **`@drawhaus/plantuml-to-excalidraw`**: PlantUML to editable elements.
- **`@drawhaus/mermaid-to-excalidraw`**: wraps the converter from Excalidraw and adds an editable mindmap. A type gets its own converter only when upstream returns it as an image. On the server it runs in a worker thread, because upstream needs a DOM: the DOM stays out of the server's globals, and a diagram that takes too long is stopped without blocking requests. A list of nodes and edges becomes a flowchart first, so both inputs share one layout. `editElements` changes a saved board without a DOM, in the main thread.
- **`@drawhaus/board-image`**: draws a board as a PNG without a browser. It runs in a child process with limits on memory and time and no environment variables, because whoever edits a board decides what is drawn ([ADR-034](adr/034-board-images-in-a-child-process.md)). When a person saves a board, their browser makes the thumbnail.

## External Dependencies

Only PostgreSQL is required.

| Dependency           | Used for                                            | Without it                                   |
| -------------------- | --------------------------------------------------- | -------------------------------------------- |
| PostgreSQL           | All data                                            | The app does not start                       |
| Redis                | Socket adapter, rate limits, snapshot deduplication | In-memory fallback, for one backend instance |
| Google, GitHub OAuth | Sign-in                                             | Email and password                           |
| Google Drive         | Export, import, automatic backup                    | The feature is off                           |
| Resend               | Invitations and password reset                      | The email is not sent                        |
| Sentry               | Error monitoring                                    | No reports                                   |
