# ADR-033: MCP over HTTP in the Backend

**Status:** accepted
**Date:** 2026-12-25

## Context

ADR-013 shipped MCP as a separate stdio package, `@rodacato/drawhaus-mcp`. It saw little use, for reasons in its design:

- An agent had to write raw Excalidraw elements and compute every coordinate. The curated spec recommended `label` on shapes, which the board does not turn into text.
- `update_diagram` replaced the whole diagram, and no tool showed the agent the result or the comments on it.
- Installing it needed a GitHub token with `read:packages` and an `.npmrc` entry, and each release had to publish it.

The Mermaid and PlantUML converters and the layout engine were already in the repo, but the package exposed neither.

## Decision

Delete the package. Agents remain first-class users, and MCP remains their way in, but the **existing backend serves it over HTTP** with the same workspace-scoped API keys as `/v1/`. The tools take meaning (Mermaid, or nodes and edges) and the server does the layout.

This ADR records the removal and the direction.

**Update (2026-12-25):** the endpoint is built at `/mcp`, with `draw`, `view` and `find`. It uses the official SDK without sessions, and refuses batches because one would count as a single request for the rate limit. It has no tool to delete or to send raw elements, on purpose. `reply` came next: open comments are part of what `view` answers, so an agent sees them before it redraws, and one more tool is enough to answer. `edit` followed, because `draw` replaces the board: it changes elements by id and does not lay the diagram out again. What it adds goes to the closest free place beside what it connects to. It runs inside the transaction that writes the scene, so it always works on what is there at that moment, and it stops after one second or on a board that is too large.

**Update (2026-12-29):** `draw` takes the name of a `folder` for a new diagram, also in `/v1/draw`, and `find` filters by it. A name, because an agent knows the project and not an id. The server never creates the folder: a typo would leave a second one, so the error lists those of the workspace instead. That list only has the folders of the key's workspace, and a folder of another workspace gets the same answer as one that does not exist. Two folders can have the same name; then both tools refuse it, because a guess would hide a diagram in the wrong place. With `diagramId` it is refused too: where a board lives is the choice of the person.

**Update (2026-12-30):** a node takes a `detail` or a `code`, also in `/v1/draw`. An Excalidraw text has one style, so each is a second text in the same group as the box and its label, and `customData.part` says which one it is. The label stays bound to the box, so names, comments and `edit` work as before. Mermaid does the layout with a filler as large as both texts. Arrows do not take a detail: a second text would stay behind when a person moves the arrow.

**Update (2026-12-30), the guide:** `guide` returns how to draw well, and the skill only calls it. A tool, because the model can call it by itself in any client: a person has to type a prompt, and clients differ in who reads a resource. Skills served over MCP would fit too, but the SDK and most clients do not support them yet. The text is the same for every key. A text written by each workspace was rejected: a member would steer the agent of another, and nobody has asked for it. An agent can still skip the guide, so the essential rules stay in the instructions of the server.

**Update (2026-12-30), the notes:** `notes` came next, in `draw`, `edit` and `/v1/draw`: sticky notes, each tied to a shape by an arrow without heads, because a line has no bindings that follow a shape. The server adds them after the layout, beside their shape, because Mermaid bends the arrows around them when it places them itself. They are also the place for more text about an arrow, beside one of its ends.

**Update (2026-12-31):** `edit` takes the name of a `folder`, or null, and moves a board that exists. The rule above still holds: where a board lives is the choice of the person, so the tool says to do it only when they ask, and only the owner of the board can, as in the app. `draw` with `diagramId` still refuses a folder, because a redraw is about the content. `find` without a text starts with the folders and the comments that wait, so an agent knows them without failing first; a tool of its own would take room in every conversation. An API key can be read-only, and then the server does not offer the tools that write.

## Alternatives Considered

- **Keep the stdio package and improve it** — rejected: the install and release cost stays, and conversion would run on each client.
- **A skill plus plain `/v1/` calls** — rejected as the only path: every agent would handle keys and curl by itself. A skill on top of the endpoint is still planned.
- **A CLI** — rejected: it brings back a package to install and publish.

## Consequences

- `packages/mcp`, its release workflow, its docs and the LLM spec in `@drawhaus/helpers` are gone. A `v*` tag no longer publishes anything.
- Versions already published on GitHub Packages keep working against `/v1/`, without support.
- `created_via = 'mcp'` stays valid, so existing diagrams keep their badge.
- The published package's diagrams are now marked `api`: only the endpoint sets `mcp`.
