# ADR-037: A Merged REST Save for Boards Without a Socket

**Status:** accepted
**Date:** 2026-12-26
**Refines:** ADR-026 (scene revisions), ADR-027 (realtime notifier port), ADR-028 (save acknowledgement)

## Context

A board whose socket was down saved with `PATCH /api/diagrams/:id`. That write replaces the scene and checks no revision, because it was made for callers that send the whole diagram (ADR-025). From a board that had not heard of the others for a while, it erased what they had saved, and their boards dropped their unsaved edits to show the result.

The socket also stopped trying after about 13 seconds, so a short cut left the board in that state until a reload. And an edit younger than the save debounce was lost when the person went Back or closed the tab.

## Decision

**A board saves in one way, a merge with a revision check, over the socket or over REST.**

- `POST /api/diagrams/:id/scene` takes the payload of `save-scene` without the room, runs the same use case, and answers `{ ok: true }` or `{ ok: false, reason }`: 409 `stale`, 403 `forbidden`, 404 `no-scene`.
- The room hears of it through `RealtimeNotifier.sceneMerged`, as `scene-updated` with the elements of the save and no `fromSocketId`. Each board merges them and keeps its unsaved edits. A tab from before this change already understands the event.
- The board uses it whenever its socket is not connected **and** in the room, since the server drops what arrives before the join. After `stale` the edits stay unsaved, and the scene that comes with the next join decides (ADR-026).
- The socket never stops trying to connect, with 5 seconds at most between attempts, and tries at once when the network is back or the tab is visible again. A refused or revoked socket still does not retry (ADR-031, ADR-032).
- Edits of a save without an answer count as unsaved when the board joins again, so a request that is still on its way cannot take them off the canvas.
- Leaving a board sends what is not confirmed, over REST because the socket is about to close. Closing the tab asks first. Somebody who draws without a pause is saved every 10 seconds.
- **A guest has no REST save.** Their edits stay on the canvas as `Unsaved` and are sent after the next join. When they leave, the socket closes only after the answer to their last save, or after its 5 s timeout.
- Comments always go over REST: each one gets an answer, and the server already tells the room.

## Alternatives Considered

- **A revision check on `PATCH`** — rejected: the public API and MCP rely on replacing the scene, and a refused replace would still not merge.
- **Send the merged scene as `scene-from-db`** — rejected: a board takes it as the scene of the server, and it is larger than what changed hands.
- **A REST save for guests with the share token** — rejected for now: it opens a second way to write without an account, for a case that the next join already solves.

## Consequences

- `PATCH /api/diagrams/:id` stays as it was. A tab that was open before the deploy still uses it when its socket is down, until it reloads.
- A new tab against a server from before this change gets a 404 for the REST save. Its edits stay unsaved until the socket is back.
- Like the save over the socket, this one does not move the revision, does not write the row of the diagram and sends no webhook. It makes no interval version and no copy in Google Drive either; the next save over the socket does.
- A guest who leaves without a connection loses what was not saved. For somebody with an account the browser keeps it (ADR-038).
- `scene-saved` no longer changes the badge while a save waits for its acknowledgement, because it does not say which save it confirms.
