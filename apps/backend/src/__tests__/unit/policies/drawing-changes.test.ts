import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isDrawingChanged } from "../../../domain/policies/drawing-changes";

describe("isDrawingChanged", () => {
  const drawn = { id: "a", type: "arrow", x: 0, startBinding: { gap: 1 } };
  const completed = { ...drawn, version: 2, seed: 1, startBinding: { mode: "orbit" } };

  it("is false when the editor only completes what an agent drew, or saves it again", () => {
    assert.equal(isDrawingChanged([drawn], [completed]), false);
    assert.equal(isDrawingChanged([completed], [completed]), false);
    assert.equal(isDrawingChanged([], []), false);
  });

  it("is true for what a person changes, adds or deletes", () => {
    assert.equal(isDrawingChanged([drawn], [{ ...completed, x: 5 }]), true);
    assert.equal(isDrawingChanged([drawn], [{ ...completed, isDeleted: true }]), true);
    assert.equal(isDrawingChanged([completed], [{ ...completed, version: 3 }]), true);
    assert.equal(isDrawingChanged([completed], [completed, { id: "b", version: 1 }]), true);
  });
});
