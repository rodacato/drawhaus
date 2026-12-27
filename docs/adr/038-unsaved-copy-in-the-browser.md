# ADR-038: A Copy of Unsaved Work in the Browser

**Status:** accepted
**Date:** 2026-12-26
**Refines:** ADR-009 (snapshots), ADR-026 (scene revisions), ADR-037 (merged REST save)

## Context

The browser kept a copy of the board in two places: the last scene in `localStorage`, and the scene of somebody who was offline for five minutes in IndexedDB. Both held whole scenes, so neither knew what the server was missing. They were read only when the same session reconnected, which is when nothing is lost, and not after a reload. The first one had no owner and stayed after a sign-out.

## Decision

**The browser keeps only the elements that the server may not have, per person and per board, and offers them when the board opens again.**

- They are in `localStorage`, because a page that closes can still write there. Each save writes its elements before it is sent and removes them when the server confirms. A failed save leaves them. An image stays until its own upload ends, because it is sent apart from its element.
- Each element is kept and removed on its own, with the merge rule of the scene. Two tabs of the same person share the copy without losing work, and what the server already has is never offered.
- The board offers the copy once, after the first scene, to somebody who can edit. A reconnect in the same visit merges by itself and asks nothing.
- When the scene was replaced (ADR-026), the unsaved edits it takes off the canvas are offered too, instead of dropped. A deletion that was not saved is not offered: there is no element to bring back.
- Recover merges them into the board as it is now. Save as a version stores them, merged into the board, as a named version, for which `POST /api/diagrams/:id/snapshots` takes `elements` and `appState`. Discard deletes them.
- **A guest has no stored copy**, because nothing says that the next guest in the same browser is the same person. They are still offered what a replace takes away while the page is open.
- Signing out waits up to 5 seconds for what is on its way, asks when there is still unsaved work or an image that was not sent, then deletes all the copies of that person. A mark stops a tab that is still open from writing another one, until that person signs in again; such a tab becomes read-only, and asks before it closes with unsaved work. If the sign-out fails, the copies are deleted all the same and the page says that the person is still signed in.
- A session that expires deletes nothing. The page then sends no more saves, and leaves without asking because the copy has the work.
- A page belongs to who opened it. If the room or any write answers that the browser now has the session of somebody else, the page keeps its work in the copy of its own person, sends nothing and asks to reload.
- Every scene from the server also removes from the copy what it already has, because the answer to a save can be lost.
- When there is no room, the images are left out first. If the elements do not fit either and the save fails, the page says so. A page that sends nothing more, or an offer that did not fit, asks before the page closes.
- A board over the 5 MB that the server takes is not sent, and is not tried again until it changes. The page says so, and the copy has the work if it fits. Before that, it tries without the content of what is deleted, which the editor keeps, so that an undo or a delete makes the board fit again.
- Copies in the two old formats are deleted when the app starts.

## Alternatives Considered

- **IndexedDB** — rejected: it has more room, but its writes are asynchronous and can be lost when the page closes.
- **Recover without asking** — rejected: after days, the person may not want an old edit on a board that others changed.
- **Read the old copies** — rejected: they do not say what was unsaved, and one of them does not say whose it was.

## Consequences

- Work survives a reload, a crash and leaving with no network, but only in the same browser.
- What is younger than the save debounce is written when the page asks before it closes, so a crash can lose the last seconds.
- An image that does not fit is lost if the page closes before it is uploaded; its element comes back without it.
- While somebody is signed in, or after their session expires, the copy can be read by whoever uses that browser profile.
