# Drawhaus Roadmap

> Strategy only: how we choose, what we will not build, and the small decisions without an ADR.

- **Where it is going:** the [vision](VISION.md#what-comes-next).
- **What is planned:** the maintainer's private board ([unpivotal](https://github.com/rodacato/unpivotal)), the only backlog. To propose a feature or report a bug, open an issue; security issues follow [SECURITY.md](../SECURITY.md).
- **What has shipped:** the [changelog](../CHANGELOG.md).
- **Why it is built this way:** the [ADRs](adr/).

---

## Prioritization Principles

When two features compete, these are the tiebreaker:

1. **Use it before building around it.** No new phase starts until the previous one is in daily use. Features that aren't used don't get expanded.
2. **Core loop first.** Draw → discuss → build is the heartbeat, for people and for agents. Anything that strengthens this loop wins over anything that extends the platform.
3. **Self-hosted simplicity wins.** If a feature makes `docker compose up` harder or requires a new external service, it needs a very strong case.
4. **Dogfood over speculation.** Build what I actually need in my workflow. If I wouldn't use it this week, it goes to the backlog.
5. **One new thing at a time.** Don't adopt a new library, a new pattern, and a new integration in the same feature. Isolate risk.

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

## Decisions without an ADR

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
