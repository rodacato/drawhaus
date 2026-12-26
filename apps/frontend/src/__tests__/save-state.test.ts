import { describe, test } from "vitest";
import assert from "node:assert/strict";
import { deriveSaveLabel, deriveSaveColor } from "../lib/save-state";

// ── deriveSaveLabel ────────────────────────────────────────

describe("deriveSaveLabel", () => {
  test("returns Ready for idle", () => {
    assert.equal(deriveSaveLabel("idle", null), "Ready");
  });

  test("returns Unsaved for pending", () => {
    assert.equal(deriveSaveLabel("pending", null), "Unsaved");
  });

  test("returns Saving... for saving", () => {
    assert.equal(deriveSaveLabel("saving", null), "Saving...");
  });

  test("returns Saved for saved without timestamp", () => {
    assert.equal(deriveSaveLabel("saved", null), "Saved");
  });

  test("returns Saved with timestamp when available", () => {
    assert.equal(deriveSaveLabel("saved", "12:30"), "Saved 12:30");
  });

  test("returns Error for error", () => {
    assert.equal(deriveSaveLabel("error", null), "Error");
  });
});

// ── deriveSaveColor ────────────────────────────────────────

describe("deriveSaveColor", () => {
  test("returns correct class for each state", () => {
    assert.ok(deriveSaveColor("idle").includes("text-text-secondary"));
    assert.ok(deriveSaveColor("pending").includes("text-warning"));
    assert.ok(deriveSaveColor("saving").includes("text-info"));
    assert.ok(deriveSaveColor("saved").includes("text-success"));
    assert.ok(deriveSaveColor("error").includes("text-error"));
  });
});
