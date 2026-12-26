# ADR-036: A Trash for Diagrams

**Status:** accepted
**Date:** 2026-12-26

## Context

Deleting a diagram deleted its row, and with it the scenes, versions, comments, images and share links. One wrong click lost all of it, and the only way back was to restore a backup of the whole instance.

## Decision

Deleting a diagram sets `deleted_at` on its row. For 30 days it can be restored, whole and in its place, or deleted for good. A job that runs every hour deletes the ones that are older.

- **In the trash, a diagram does not exist.** `DiagramRepository` leaves it out of every method that does not name the trash, and `ShareRepository.findByToken` ignores its links. Every path to a diagram starts in one of those two, so routes, MCP and sockets need no check of their own. **A new query on `diagrams` must leave out the rows with `deleted_at`.**
- **Its open boards close.** The sockets that have it open, or are joining it, get `access-revoked` with `diagram-deleted`.
- **Whoever could delete it can restore it**: its owner, or an admin of its workspace.
- **Deleting for good only works from the trash**, so no single request loses a diagram.
- `DELETE /api/diagrams/:id` and `DELETE /v1/diagrams/:id` keep their contract: afterwards the diagram answers 404.
- The webhook `diagram.deleted` fires when it goes to the trash, and `diagram.updated` when it comes back.

## Alternatives Considered

- **A table of deleted diagrams** — rejected: scenes, versions, comments, images and links hang from the row of the diagram, and all of them would have to move there and back.
- **An event of its own for a restore** — rejected: subscribers choose their events from a fixed list, and those who follow a diagram already listen to `diagram.updated`.

## Consequences

- The images in the trash still count toward the limit of their owner. Deleting them for good makes room.
- When the folder is deleted meanwhile, the diagram comes back without a folder. When its workspace or its owner is deleted, what happened to a diagram before still happens to it.
- The version before this one does not know `deleted_at`: after a rollback, the diagrams in the trash are visible again.
