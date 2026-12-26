# ADR-034: Board Images in a Child Process

**Status:** accepted
**Date:** 2026-12-25

## Context

The browser made every image of a board. A diagram that an agent drew had an empty card on the dashboard until a person opened and saved it, and the agent could not see its own drawing.

The exporter of Excalidraw expects a browser. Whoever can edit a board decides what is drawn: one rectangle of 9 million pixels with a hachure fill uses up the memory of the process that draws it.

## Decision

The backend draws the PNG with the exporter of Excalidraw, on jsdom and `@napi-rs/canvas`, in the package `@drawhaus/board-image`. The image looks like the board because the code and the fonts are the same.

- It runs in a **child process**, one image at a time, with limits of memory and time. When a board exceeds them, that process is stopped and the next image starts another. The heap limit of Node does not count the canvas and the fonts, so a thread in that process also watches its total memory and ends it above 512 MB. It gets no environment variables. That is not a sandbox: it still runs as the user of the server.
- Excalidraw is **bundled** when the package is built, because Node refuses some of its imports.
- **Thumbnails** are drawn after a write that does not come from a browser, from a queue in memory that takes turns between users. A failure is only logged, and a restart loses what waits; the next write tries again.

## Alternatives Considered

- **`@excalidraw/cli`, or a headless browser** — rejected: a browser in the image of the server, for a picture that takes 20 ms without it.
- **A worker thread**, as the Mermaid converter uses — rejected: the canvas keeps memory outside of the heap that a worker can limit, and it is native code, whose crash would end the server.
- **SVG** — rejected for now: agents see PNG, not SVG.

## Consequences

- The process uses about 170 MB while it works, more with a very large board, and ends after a minute without work.
- An upgrade of Excalidraw can need another piece of the browser in `dom.ts`. The tests of the package draw real boards and look at the pixels.
- The production image installs two font packages, for emoji and symbols. Text in scripts that no font there has, such as Thai or Hindi, does not appear.
- Images pasted on a board appear as empty boxes, because the painter does not get their files ([ADR-035](035-board-files-in-postgres.md)).
