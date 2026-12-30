# Drawhaus Socket Protocol

Socket.IO event contract for realtime collaboration.

## Connection

- **Transport:** Socket.IO with `msgpack` parser
- **Primary transport:** WebSocket (polling fallback)
- **Auth:** Session cookie (`drawhaus_session`) or share token, checked at the handshake (see below)
- **Scaling:** Optional Redis adapter for multi-server deployments

### Handshake

A connection must present a session cookie on the upgrade request or a share token in Socket.IO's
`auth` option (`io(url, { auth: { shareToken } })`). The server refuses anything else before
`connection`, with `connect_error`:

| `err.data.reason` | When                                                                        |
| ----------------- | --------------------------------------------------------------------------- |
| `unauthenticated` | No live session for a user who is not disabled, and no unexpired share link |
| `server-error`    | The credential lookup failed                                                |

`err.message` is `"Not authorized to connect. Reload the page."`, meant for humans and for older
clients that display it as is; clients branch on `reason`. Socket.IO does not retry a refused
socket (`socket.active` is `false`), so the client shows the refusal and stops. The handshake only
admits the connection: `join-room` and `join-room-guest` still resolve the credential and decide
the room and role. See [ADR-031](adr/031-socket-handshake-auth.md).

### Revoked Access

Logout, a password reset, an admin disabling or deleting the user, account deletion and share-link
revoke close the sockets that credential admitted, after the credential is deleted. Moving a diagram
to the trash closes the sockets that have it open or are joining it. Deleting a workspace, or the account of its owner,
closes its diagrams for each person who can no longer open them. Moving a diagram to another
workspace, or transferring it, does the same for each person who can no longer open it or edit it.
In all these cases a share link follows who made it: it ends when they can no longer open the
diagram, becomes a viewer link when they can only read it, and its guests are closed. The links of
the owner of the diagram keep working.

A person who leaves a workspace, or is removed from it, loses their share links on its diagrams, and
the guests of those links are closed. When a member becomes a viewer, their editor links there become
viewer links, and the guests are closed so that they come back with the new role. In both cases all
the sockets of the person are closed. Deleting an account closes everybody who has one of its
diagrams open, and the guests of the links that it made on diagrams of other people.

Each closed socket first receives `access-revoked`, then
a server disconnect (`reason` on the client: `io server disconnect`), which Socket.IO does not retry:

| `reason`             | When                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------ |
| `session-ended`      | The socket's session was logged out, or all of its user's sessions ended             |
| `share-link-revoked` | The socket was admitted with, or joined a board through, a deleted link              |
| `access-changed`     | A role changed, also that of a link, or the person can no longer open the board      |
| `diagram-deleted`    | The board went to the trash or its owner was deleted; everybody who had it is closed |

Logout closes only that session's sockets. A share-link revoke does not close sockets that were
admitted and joined with a session cookie. An expired session or link is not closed while
connected, and its reconnect is refused. See [ADR-032](adr/032-close-sockets-on-revoke.md).

### Reconnection

After any other cut the client never stops trying, with 5 s at most between attempts. It tries at
once when the browser is online again or the tab is visible again. A client is live only from
the `scene-from-db` that answers its join until the next `disconnect`: the server drops the room
events that arrive before the join, so until then the client sends no scene event, and saves over REST (see
[Saves Without the Socket](#saves-without-the-socket)).

## Room Model

```
diagram (roomId)            ← presence, comments, snapshots
  └── scene (roomId:sceneId) ← element sync, cursors, viewports
```

Each diagram is a Socket.IO room. Scenes are sub-rooms scoped to `{roomId}:{sceneId}`.

---

## Events Reference

### Room Lifecycle

| Direction | Event             | Payload                             | Description                                      |
| --------- | ----------------- | ----------------------------------- | ------------------------------------------------ |
| C → S     | `join-room`       | `{ roomId }`                        | Join as authenticated user (uses session cookie) |
| C → S     | `join-room-guest` | `{ shareToken, guestName }`         | Join as guest via share link                     |
| S → C     | `room-joined`     | `{ roomId, role, userId }`          | Confirms successful join                         |
| S → C     | `room-error`      | `{ message }`                       | Join failed (never a save outcome)               |
| S → C     | `event-error`     | `{ event, message }`                | Payload of `event` failed validation (see below) |
| S → Room  | `room-presence`   | `{ roomId, users: PresenceUser[] }` | Updated user list on join/leave                  |
| S → Room  | `cursor-left`     | `{ userId }`                        | User disconnected from room                      |
| S → C     | `access-revoked`  | `{ reason }`                        | Credential revoked; a server disconnect follows  |

### Payload Validation

An event whose name is not a string is dropped, and its ack answers `invalid-payload`.
Every client → server payload is checked against a Zod schema before any handler logic runs
(`onEvent` in `infrastructure/socket/helpers.ts`). A payload that fails is dropped and only the
sender receives `event-error` with `{ event, message: "Invalid payload" }` (subject to the `invalid`
rate limit below). It is deliberately
separate from `room-error`, which clients treat as a failed connection: a malformed event must not
tear down a session. Exceptions thrown inside a handler are logged server-side and never reach the
process. Optional `sceneId` fields accept `null` as well as omission. Comment events apply the same
limits as their REST routes: `body` 1–5000 characters (trimmed), `elementId` up to 200, and
`threadId` / `sceneId` must be UUIDs.

### Acknowledgements

A client may pass a Socket.IO ack callback after the payload of any client → server event. It is
optional: an event sent without one behaves exactly as before. When one is sent, `onEvent` answers
it at most once with `{ ok: true, ... }` or `{ ok: false, reason }`, where `reason` is
`invalid-payload` for a payload the schema rejected — including one dropped over the `invalid` rate
limit — and `server-error` for a handler that threw.
Only `save-scene` answers its own outcomes today; every other handler leaves the callback to the
wrapper, so a client that acks them waits for its own timeout. See
[ADR-028](adr/028-save-acknowledgement.md).

### Scene Sync

| Direction | Event                  | Payload                                                                        | Description                                               |
| --------- | ---------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------- |
| S → C     | `scene-from-db`        | `{ elements, appState, scenes?, activeSceneId, revision, edits? }`             | Scene data (see below)                                    |
| C → S     | `scene-update`         | `{ roomId, sceneId?, elements, revision? }`                                    | Broadcast full element state (fallback for large changes) |
| S → Room  | `scene-updated`        | `{ roomId, sceneId, fromUserId, fromSocketId, elements, revision }`            | Relayed full element state, or a save merged over REST    |
| C → S     | `scene-delta`          | `{ roomId, sceneId?, changed, removedIds, revision? }`                         | Incremental element changes (preferred)                   |
| S → Room  | `scene-delta-received` | `{ roomId, sceneId, fromUserId, fromSocketId, changed, removedIds, revision }` | Relayed incremental changes                               |
| C → S     | `save-scene`           | `{ roomId, sceneId?, elements, appState, revision? }`                          | Persist scene to database (server-side merge)             |
| S → C     | `scene-saved`          | `{ roomId, sceneId }`                                                          | Confirms save succeeded (kept for clients without an ack) |

`scene-from-db` is sent in four situations: on join, to the whole room after a snapshot restore,
to the whole room after a content `PATCH` (public API, MCP, tabs older than ADR-037), and to a single
client whose `save-scene` was refused as stale. It always carries the scene's current `revision`.
The three room-wide cases go through the `RealtimeNotifier` port ([ADR-027](adr/027-realtime-notifier-port.md)).

### Save Outcomes

`save-scene` answers the sender's ack callback on every path:

| Response                                | When                                                   |
| --------------------------------------- | ------------------------------------------------------ |
| `{ ok: true, sceneId }`                 | Written and merged; `scene-saved` is emitted too       |
| `{ ok: false, reason: "not-in-room" }`  | The socket never joined `roomId`                       |
| `{ ok: false, reason: "forbidden" }`    | The sender cannot edit the room                        |
| `{ ok: false, reason: "no-scene" }`     | No `sceneId` given and no active scene to fall back on |
| `{ ok: false, reason: "stale" }`        | Refused by the revision check; `scene-from-db` follows |
| `{ ok: false, reason: "server-error" }` | The save threw                                         |
| `{ ok: false, reason: "maintenance" }`  | Maintenance mode is on and the sender is not an admin  |

During maintenance the comment events are refused too, with `comment-rejected` and the reason
`failed`. Each refused save or comment also gets a `maintenance` event, without a payload, so the
page can say why. Each server knows the setting from memory, so a change made in another container
takes up to 5 s. A change of role reaches the open sockets of that user at once. Joining, cursors and scene deltas go on, so an open board keeps its content and can save
it later.

A failed save is never reported as `room-error`, which clients treat as a lost connection. The
client emits with a 5 s ack timeout and reports the board as saved only on `{ ok: true }`; a
refusal and a timeout both show `Error`. With newer edits pending it shows `Unsaved` instead of
`Saved`, and it ignores `scene-saved` while a save waits for its ack. A client that sends no
callback still saves and still receives `scene-saved`.

### Saves Without the Socket

`POST /api/diagrams/:id/scene` takes `{ sceneId?, elements, appState, revision? }` and is the same
save: merged, and checked against the revision. It answers `{ ok: true }`, or `{ ok: false, reason }`
with 409 `stale`, 409 `other-person`, 403 `forbidden` or 404 `no-scene`. The room receives the elements as
`scene-updated` with `fromSocketId: null`, and merges them. No `scene-from-db` follows a `stale`
answer: the edits stay unsaved until the next join brings the scene.

The session cookie belongs to the browser, so somebody else can sign in while a board is open. The
`scene-from-db` that answers a signed-in join carries the `userId` of the account, as `room-joined`
does. Every write over REST names who opened the page in the header `X-Page-User`, and any route that
needs a session refuses another person with 409 `other-person`. In both cases the client disconnects,
sends nothing more and asks to reload.

The server takes 5 MB at most, and closes a socket that sends a larger message. A client measures a
message before it sends it, tries REST when only that one fits, and does not send what fits in neither.
A deleted element keeps all of its content in the editor, so a scene that does not fit goes without
the content of what is deleted. After a change that was too large for the room, the next save also
sends the whole scene as `scene-update`.

A signed-in client uses it whenever it is not live, and when it leaves the board with edits that no
save has confirmed. A guest has no REST save: their edits wait for the next join, and when they leave
the client disconnects after the ack of the last save. See [ADR-037](adr/037-merged-rest-save.md).

### Scene Revisions

A scene's `revision` counts the writes that **replaced** it — a snapshot restore, or a content
`PATCH` through the API or MCP (ADR-025). A merged `save-scene` never moves it.

Clients tag `save-scene`, `scene-delta` and `scene-update` with the revision their copy is based
on, the one they last received in `scene-from-db`:

- The server refuses a `save-scene` whose revision is not the scene's current one, writes nothing,
  and answers that client with `scene-from-db` instead of `scene-saved`. Without this, a save
  computed before a restore and arriving after it merges the removed elements back in.
- A client drops a relayed `scene-delta-received` / `scene-updated` tagged with a revision older
  than its own.
- On `scene-from-db` with a different revision, a client replaces its canvas and offers the
  person the unsaved edits that this took away; on the same revision (a reconnect) it keeps them.
- `scene-from-db` carries `edits: [{ baseRevision, patches, removedIds, addedIds }]` when the latest
  writes each changed only a part of the scene (the MCP tool `edit`). It goes to the room, and to a
  client whose save was refused because of one. The client applies the ones from its own revision
  on and keeps its unsaved work: a patch goes over its own copy of an element that it also changed.
  A client that finds no edit on its revision, or does not know the field, replaces its canvas. A
  notice with `edits` for a revision older than the client's own is ignored.
- A payload with no revision is accepted unchecked, so a tab that predates this contract keeps
  working until it reloads.

See [ADR-026](adr/026-scene-revisions.md).

### Edit Lock (deprecated — no-op)

**Concurrent editing** replaced the global edit lock. Multiple users can edit simultaneously. Conflicts are resolved via element-level merge (higher `version` wins, then the lower `versionNonce`). Events are preserved for backwards compatibility but have no functional effect — `request-edit-lock` always responds with `acquired: true`.

| Direction | Event                | Payload                                            | Description                           |
| --------- | -------------------- | -------------------------------------------------- | ------------------------------------- |
| C → S     | `request-edit-lock`  | `{ roomId }`                                       | Always responds with acquired (no-op) |
| S → C     | `edit-lock-acquired` | `{ roomId, holder: { userId, userName } }`         | Always sent immediately               |
| C → S     | `release-edit-lock`  | `{ roomId }`                                       | No-op                                 |
| S → Room  | `edit-lock-status`   | `{ roomId, holder: { userId, userName } \| null }` | Lock state broadcast (compat)         |

### Raise Hand

Lightweight signaling for requesting attention or indicating a question. Not tied to the edit lock.

| Direction | Event          | Payload                        | Description                |
| --------- | -------------- | ------------------------------ | -------------------------- |
| C → S     | `raise-hand`   | `{ roomId }`                   | Signal raised hand to room |
| S → Room  | `hand-raised`  | `{ roomId, userId, userName }` | Hand raised broadcast      |
| C → S     | `lower-hand`   | `{ roomId }`                   | Lower hand                 |
| S → Room  | `hand-lowered` | `{ roomId, userId }`           | Hand lowered broadcast     |

### Cursors & Viewports (volatile)

Pointer movement and viewport events use `socket.volatile` — messages may be dropped under backpressure. This is intentional; these are ephemeral and high-frequency. A pointer event that nothing makes up for, such as a click, is sent with `volatile: false` and has to arrive, up to 30 a second.

Pointer positions are in the coordinates of the drawing, so they mean the same at any zoom, scroll and window size. `samples` is the path since the last event, recorded by the `PointerBatcher` of Excalidraw and replayed by its `updateCollaboratorPointer`.

| Direction | Event               | Payload                                          | Description                               |
| --------- | ------------------- | ------------------------------------------------ | ----------------------------------------- |
| C → S     | `pointer-move`      | `{ roomId, pointer, button, samples, volatile }` | Send the pointer, or the laser            |
| S → Room  | `pointer-moved`     | `{ userId, pointer, button, samples }`           | Relayed pointer                           |
| C → S     | `selection-change`  | `{ roomId, elementIds }`                         | Send what is selected, up to 500 elements |
| S → Room  | `selection-changed` | `{ userId, elementIds }`                         | Relayed selection                         |
| C → S     | `viewport-update`   | `{ roomId, scrollX, scrollY, zoom }`             | Send viewport state                       |
| S → Room  | `viewport-updated`  | `{ userId, scrollX, scrollY, zoom }`             | Relayed viewport (volatile)               |
| C → S     | `request-viewport`  | `{ roomId, targetUserId }`                       | Request another user's viewport           |
| S → C     | `provide-viewport`  | `{ requesterId }`                                | Asks target to send their viewport        |

### Comments

| Direction  | Event              | Payload                                 | Description                                              |
| ---------- | ------------------ | --------------------------------------- | -------------------------------------------------------- |
| C → S      | `comment-create`   | `{ roomId, elementId, body, sceneId? }` | Create new comment thread                                |
| S → Room   | `comment-created`  | `{ roomId, thread }`                    | New thread broadcast                                     |
| C → S      | `comment-reply`    | `{ roomId, threadId, body }`            | Reply to thread                                          |
| S → Room   | `comment-replied`  | `{ roomId, threadId, reply }`           | Reply broadcast                                          |
| C → S      | `comment-resolve`  | `{ roomId, threadId, resolved }`        | Resolve/unresolve thread                                 |
| S → Room   | `comment-resolved` | `{ roomId, thread }`                    | Resolution broadcast                                     |
| C → S      | `comment-delete`   | `{ roomId, threadId }`                  | Delete thread                                            |
| S → Room   | `comment-deleted`  | `{ roomId, threadId }`                  | Deletion broadcast                                       |
| S → Sender | `comment-rejected` | `{ action, reason }`                    | A comment event was dropped (`rate-limited` or `failed`) |

The four `S → Room` events above are also emitted for the REST comment routes, which are the only
ones the client uses: the `C → S` events stay for tabs from before that. The client loads the
comments again each time it is back in the room. `POST /comments/:threadId/like` has no socket counterpart
and broadcasts nothing. A `reply` written over MCP is broadcast too; its `agentName` is the name of the API
key, and `null` when a person wrote it.

### Title

| Direction | Event             | Payload                | Description                                                                                |
| --------- | ----------------- | ---------------------- | ------------------------------------------------------------------------------------------ |
| S → Room  | `diagram-renamed` | `{ diagramId, title }` | The title was written through REST, `/v1` or MCP. Also sent to whoever joins or reconnects |

### Snapshots

| Direction | Event               | Payload                                 | Description                                                                                    |
| --------- | ------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| S → Room  | `snapshot-created`  | `{ diagramId, snapshot? }`              | Auto-snapshot on interval or last editor disconnect; also on manual create and after a restore |
| S → Room  | `snapshot-restored` | `{ diagramId, restoredBy, snapshotId }` | A snapshot was restored; followed by `scene-from-db`                                           |

### Drive Sync

| Direction | Event               | Payload                       | Description                                                            |
| --------- | ------------------- | ----------------------------- | ---------------------------------------------------------------------- |
| S → C     | `drive-sync-status` | `{ sceneId, synced, error? }` | Google Drive sync result for the signed-in saver; never sent to guests |

---

## Rate Limits

| Bucket      | Max per second | Applied to                               |
| ----------- | -------------- | ---------------------------------------- |
| `scene`     | 30             | `scene-update`, `scene-delta`            |
| `cursor`    | 60             | `pointer-move`, `viewport-update`        |
| `selection` | 12             | `selection-change`                       |
| `comment`   | 10             | All comment events                       |
| `invalid`   | 10             | Payloads of any event the schema rejects |

Limits are per socket, over a fixed one-second window, and an event over its limit is dropped.
Up to the `invalid` limit, each rejected payload is logged and answered with `event-error`. Past
it, the rest of the window's rejected payloads produce neither: one warning is logged when the
limit trips, so a flood leaves evidence without costing a log line per frame. Their ack callback,
when one was sent, is still answered with `invalid-payload`; it is one packet back per packet in,
and a client waiting on it must not be left to its timeout. Valid payloads never count against
`invalid`.

Unlike HTTP rate limiting, socket limits stay active when `NODE_ENV=test`: the client's own
throttles (below) keep a normal session well under them.

## Types

```typescript
type PresenceUser = {
  userId: string;
  name: string;
  isGuest: boolean;
};

type Role = "owner" | "editor" | "viewer";
```

## Throttling (Client-Side)

| Event              | Throttle                      | Notes                                            |
| ------------------ | ----------------------------- | ------------------------------------------------ |
| `scene-update`     | 50ms (100ms if >200 elements) | Adaptive based on scene complexity               |
| `pointer-move`     | 33ms                          | One batch with the whole path since the last one |
| `selection-change` | 100ms                         | Only when the selection is different             |
| `viewport-update`  | 100ms                         |                                                  |
| `save-scene`       | 1200ms debounce, 10s at most  | 5s ack timeout; over REST when it is not live    |
