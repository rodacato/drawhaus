# ADR-035: Board Files in Postgres

**Status:** accepted
**Date:** 2026-12-26

## Context

An Excalidraw scene only has the id of each image. The editor hands over the content apart, as `files`, and Drawhaus never saved it: an image was lost on reload, and nobody else saw it.

Members of a board and guests with a share link, who have no account, both need to read and add images.

## Decision

A table, `diagram_files`, keeps the images of each board as bytes. Its own routes serve them, `/api/board-files/diagram/...` for members and `/api/board-files/shared/...` for a share link, with the access of each.

- **The browser sends an image apart from the scene**, as soon as it is on the board, and tries again when it fails. It goes on after leaving the board. The badge does not say "Saved" until both arrived, and the browser asks before it closes the page with an image on its way. Whoever misses an image asks for it again for about a minute, because its author may still be sending it, and later once a minute while the board changes.
- **A file never changes.** Excalidraw names it by its content, so it is sent once and browsers may keep it.
- **Files outlive their element**, because an undo or an old version can bring it back. When there is no room for a new one, those that neither the board nor a version uses are deleted, except the ones of the last hour. The rest go with the board.
- **A guest only gets what the board shows now**, not an image that was taken off it.
- **Limits:** 5 MB for an image, 50 MB for a board and 1 GB for all the boards of one owner, and a rate limit apart from the general one, which a board with many images would use up when it opens.
- Anyone who can edit chooses the bytes, and an SVG can have scripts. The response is a download with a `sandbox` policy, so it does not run when it is opened as a page.

## Alternatives Considered

- **Files on the disk of the server** — rejected: `pg_dump` does not include them, so a restore would bring back boards without their images, and copies and deletions would need code of their own.
- **S3 or similar** — rejected: one more service for whoever self-hosts.
- **Inside the scene**, as data URLs — rejected: every save, broadcast and version would carry each image again.
- **The socket**, which already knows who may edit — rejected: large messages would hold up the edits of everyone, and browsers could not cache them.

## Consequences

- The database and its backups grow with the images.
- Templates, Google Drive and the pictures drawn by the server ([ADR-034](034-board-images-in-a-child-process.md)) do not have the images yet.
- `/v1` and MCP return the elements of an image without its content.
