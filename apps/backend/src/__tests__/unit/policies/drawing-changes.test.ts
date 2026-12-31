import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isDrawingChanged } from "../../../domain/policies/drawing-changes";

describe("isDrawingChanged", () => {
  const drawn = { id: "a", type: "arrow", x: 0, startArrowhead: "crowfoot_one" };
  // As the editor saves it after opening it, with nothing changed.
  const opened = { ...drawn, version: 2, index: "a0", angle: 0, startArrowhead: "cardinality_one" };

  it("is false when the editor only completes what an agent drew, or saves it again", () => {
    assert.equal(isDrawingChanged([drawn], [opened]), false);
    assert.equal(isDrawingChanged([{ ...drawn, version: 1 }], [opened]), false);
    assert.equal(isDrawingChanged([{ ...drawn, version: 4 }], [{ ...opened, version: 5 }]), false);
    assert.equal(isDrawingChanged([opened], [{ ...opened }]), false);
    assert.equal(isDrawingChanged([], []), false);
  });

  it("is false for a stored element that the save did not touch", () => {
    assert.equal(isDrawingChanged([drawn], [drawn]), false);
  });

  it("is true for what a person changes, adds or deletes", () => {
    assert.equal(isDrawingChanged([drawn], [{ ...opened, version: 3, x: 5 }]), true);
    assert.equal(isDrawingChanged([drawn], [{ ...opened, version: 3, angle: 1.5 }]), true);
    assert.equal(isDrawingChanged([drawn], [{ ...opened, version: 3, isDeleted: true }]), true);
    assert.equal(isDrawingChanged([opened], [{ ...opened, version: 3 }]), true);
    assert.equal(isDrawingChanged([opened], [opened, { id: "b", version: 1 }]), true);
  });
});
