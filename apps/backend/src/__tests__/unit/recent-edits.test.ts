import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { RecentEdits } from "../../application/helpers/recent-edits";

const edit = (baseRevision: number, removedIds: string[] = []) => ({
  baseRevision,
  patches: {},
  removedIds,
  addedIds: [],
});

describe("RecentEdits", () => {
  let recent: RecentEdits;
  const bases = (id: string, revision: number) =>
    recent.leadingTo(id, revision).map(({ baseRevision }) => baseRevision);

  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"] });
    recent = new RecentEdits();
  });
  afterEach(() => mock.timers.reset());

  it("gives the edits that lead to a revision, and stops at a gap", () => {
    for (const base of [1, 3, 4, 5]) recent.record("a", edit(base));
    recent.record("b", edit(2));

    assert.deepEqual(bases("a", 6), [3, 4, 5]);
    assert.deepEqual(bases("a", 5), [3, 4]);
    assert.deepEqual(bases("a", 8), []);
  });

  it("forgets a write that did not happen, and those that are old", () => {
    recent.record("a", edit(1));
    recent.record("a", edit(2));
    recent.forget("a", 2);
    assert.deepEqual(bases("a", 3), []);
    assert.deepEqual(bases("a", 2), [1]);

    mock.timers.tick(30_000);
    assert.deepEqual(bases("a", 2), []);
  });

  it("does not keep a very large edit, nor many", () => {
    recent.record("big", edit(1, ["x".repeat(200_000)]));
    for (let i = 0; i < 60; i++) recent.record("a", edit(i));

    assert.deepEqual(bases("big", 2), []);
    assert.equal(bases("a", 60).length, 50);
  });
});
