import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { expandLabels } from "../labels.js";

type El = Record<string, any>;
const expand = (...elements: El[]) => expandLabels(elements) as El[];
const box = { id: "box", type: "rectangle", x: 100, y: 50, width: 200, height: 80 };

describe("expandLabels", () => {
  it("binds the text and its shape to each other, in the center", () => {
    const [shape, text] = expand({ ...box, strokeColor: "#f00", label: { text: "API" } });

    assert.equal("label" in shape, false);
    assert.deepEqual(shape.boundElements, [{ type: "text", id: text.id }]);
    assert.equal(text.containerId, "box");
    assert.equal(text.strokeColor, "#f00");
    assert.equal(text.x + text.width / 2, 200);
    assert.equal(text.y + text.height / 2, 90);
  });

  it("keeps the arrows bound to a shape", () => {
    const arrow = { type: "arrow", id: "a" };
    const [shape, text] = expand({ ...box, boundElements: [arrow], label: { text: "API" } });

    assert.deepEqual(shape.boundElements, [arrow, { type: "text", id: text.id }]);
  });

  it("puts the label of an arrow in the middle of its path", () => {
    const [, text] = expand({
      id: "a",
      type: "arrow",
      x: 10,
      y: 10,
      points: [
        [0, 0],
        [100, 0],
        [100, 60],
      ],
      label: { text: "calls" },
    });

    assert.equal(text.x + text.width / 2, 110);
    assert.equal(text.y + text.height / 2, 10);
  });

  it("wraps a long label and makes the shape taller to hold it", () => {
    const label = "Validates the token and loads the permissions of the user";
    const [shape, text] = expand({ ...box, height: 40, label: { text: label } });

    assert.ok(text.text.split("\n").length > 1);
    assert.equal(text.originalText, label);
    assert.ok(text.width <= box.width - 10);
    assert.ok(shape.height >= text.height + 10);
  });

  it("replaces the text that the shape already holds", () => {
    const first = expand({ ...box, label: { text: "Old" } });
    const second = expand({ ...first[0], label: { text: "New" } }, first[1]);

    assert.deepEqual(
      second.map((el) => el.id),
      first.map((el) => el.id),
    );
    assert.equal(second[1].text, "New");
  });

  it("gives an id to a labeled shape that has none", () => {
    const { id: _id, ...anonymous } = box;
    const [shape, text] = expand({ ...anonymous, label: { text: "API" } });

    assert.equal(typeof shape.id, "string");
    assert.equal(text.containerId, shape.id);
  });

  it("writes the label of an element that cannot hold text as free text", () => {
    const [line, text] = expand({
      id: "l",
      type: "line",
      x: 0,
      y: 0,
      points: [
        [0, 0],
        [100, 0],
      ],
      label: { text: "border" },
    });

    assert.equal(line.boundElements, undefined);
    assert.equal(text.containerId, null);
    assert.equal(text.text, "border");
  });

  it("splits a word that is wider than the shape, without losing characters", () => {
    const word = "x".repeat(100);
    const [, text] = expand({ ...box, label: { text: `id ${word}` } });

    assert.equal(text.text.replaceAll("\n", ""), `id${word}`);
    assert.ok(text.width <= box.width - 10);
  });

  it("accepts an empty reference among the bound elements", () => {
    const [shape, text] = expand({ ...box, boundElements: [null], label: { text: "API" } });

    assert.deepEqual(shape.boundElements, [{ type: "text", id: text.id }]);
  });

  it("accepts an arrow with more points than a call can take as arguments", () => {
    const points = Array.from({ length: 200_000 }, (_, i) => [i, 0]);
    const [, text] = expand({ id: "a", type: "arrow", x: 0, y: 0, points, label: { text: "go" } });

    assert.equal(text.text, "go");
  });

  it("only drops an empty label, and leaves deleted elements alone", () => {
    const deleted = { ...box, isDeleted: true, label: { text: "gone" } };

    assert.deepEqual(expand({ ...box, label: { text: " " } }, deleted), [box, deleted]);
  });
});
