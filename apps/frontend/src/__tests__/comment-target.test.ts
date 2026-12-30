import { describe, expect, test } from "vitest";
import { commentTarget } from "@/lib/comment-target";

const elements = [
  { id: "a", type: "rectangle" },
  { id: "a:label", type: "text", containerId: "a" },
  { id: "a:detail", type: "text", customData: { part: "detail" } },
  { id: "b", type: "rectangle" },
  { id: "note", type: "text" },
];

describe("commentTarget", () => {
  test("is the only element that is selected", () => {
    expect(commentTarget(elements, { a: true, b: false })).toBe("a");
    expect(commentTarget(elements, {})).toBeNull();
    expect(commentTarget(elements, undefined)).toBeNull();
  });

  test("is the box when its texts are selected with it", () => {
    // What the editor selects with one click on the box.
    const group = { a: true, "a:label": true, "a:detail": true };
    expect(commentTarget(elements, group)).toBe("a");
    expect(commentTarget(elements, { ...group, b: true })).toBeNull();
  });

  test("is nothing when two things are selected", () => {
    expect(commentTarget(elements, { a: true, b: true })).toBeNull();
    expect(commentTarget(elements, { a: true, note: true })).toBeNull();
  });
});
