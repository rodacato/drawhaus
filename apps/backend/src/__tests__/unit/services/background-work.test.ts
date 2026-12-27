import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { finishBackgroundWork, runInBackground } from "../../../infrastructure/background-work";

describe("background work", () => {
  it("is waited for until it finishes", async () => {
    let send = () => {};
    let finished = false;
    runInBackground(new Promise<void>((resolve) => (send = resolve)));

    const waiting = finishBackgroundWork().then(() => (finished = true));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(finished, false);

    send();
    await waiting;
    assert.equal(finished, true);
  });
});
