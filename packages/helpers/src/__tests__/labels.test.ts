import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { expandLabels } from "../labels.js";
import { validateElements } from "../validator.js";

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

  it("binds the text to a sticky note", () => {
    const [note, text] = expand({ ...box, type: "stickynote", label: { text: "Remember" } });

    assert.deepEqual(note.boundElements, [{ type: "text", id: text.id }]);
    assert.equal(text.containerId, "box");
  });

  it("keeps a long text of a sticky note off its margins and its date", () => {
    const text = { text: "Validates the token and loads the permissions of the user. ".repeat(4) };
    const [note, label] = expand({ ...box, type: "stickynote", height: 200, label: text });

    assert.ok(label.width <= note.width - 32);
    assert.ok(label.y >= note.y + 16);
    assert.ok(label.y + label.height <= note.y + note.height - 36);
    assert.ok(note.height > 200);
    assert.equal(note.baseHeight, 200);
    assert.equal(label.baseFontSize, 20);
  });

  it("gives a tiny sticky note the smallest size that the board draws", () => {
    const [note, label] = expand({
      ...box,
      type: "stickynote",
      width: 60,
      height: 40,
      label: { text: "Hi" },
    });

    assert.deepEqual([note.width, note.height], [75, 75]);
    assert.equal(label.x + label.width / 2, note.x + 37.5);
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

  it("puts the label of an arrow where labelPosition says", () => {
    const points = [
      [0, 0],
      [100, 0],
      [100, 100],
    ];
    const label = { text: "calls", labelPosition: 0.25 };
    const [, text] = expand({ id: "a", type: "arrow", x: 0, y: 0, points, label });

    assert.equal(text.x + text.width / 2, 50);
    assert.equal(text.labelPosition, 0.25);
  });

  it("wraps a long label and makes the shape taller to hold it", () => {
    const label = "Validates the token and loads the permissions of the user";
    const [shape, text] = expand({ ...box, width: 100, height: 40, label: { text: label } });

    assert.ok(text.text.split("\n").length > 1);
    assert.equal(text.originalText, label);
    assert.ok(text.width <= 90);
    assert.ok(shape.height >= text.height + 10);
  });

  it("uses a smaller font before it makes the shape taller", () => {
    const label = { text: "Loads the permissions of the user" };
    const [shape, text] = expand({ ...box, height: 40, label });

    assert.equal(shape.height, 40);
    assert.ok(text.fontSize < 20);
    assert.ok(text.height <= 30);
  });

  it("uses a smaller font before it breaks a word", () => {
    const [, text] = expand({ ...box, width: 90, label: { text: "Drawhaus" } });

    assert.equal(text.text, "Drawhaus");
    assert.ok(text.fontSize < 20);
  });

  it("puts the label at the top of the shape when it asks for that", () => {
    const [shape, text] = expand({ ...box, label: { text: "User", verticalAlign: "top" } });

    assert.equal(text.y, shape.y + 5);
    assert.equal(text.verticalAlign, "top");
  });

  it("keeps the text that a shape already holds, and drops the label", () => {
    const typed = { id: "t", type: "text", x: 0, y: 0, text: "Gateway" };
    const label = { text: "API" };

    const byContainer = { ...typed, containerId: "box" };
    assert.deepEqual(expand({ ...box, label }, byContainer), [box, byContainer]);

    const bound = { ...box, boundElements: [{ type: "text", id: "t" }] };
    assert.deepEqual(expand({ ...bound, label }, typed), [bound, typed]);
  });

  it("does not take a text without id for the text of the shape", () => {
    const free = { type: "text", x: 0, y: 0, text: "free" };
    const shape = { ...box, boundElements: [{ type: "arrow" }], label: { text: "API" } };

    assert.deepEqual(
      expand(shape, free).map((el) => el.text),
      [undefined, "API", "free"],
    );
  });

  it("measures a Korean syllable as one character", () => {
    const [, text] = expand({ ...box, label: { text: "한국어" } });

    assert.equal(text.width, 60);
  });

  it("produces elements that are valid when they are written back", () => {
    const [shape, text] = expand({ ...box, label: { text: "x".repeat(2000) } });

    assert.ok(text.text.length > 2000);
    assert.deepEqual(validateElements([shape, text]).errors, []);
  });

  it("writes a long label of an image in a way that can be written back", () => {
    const image = { ...box, type: "image", width: 20, label: { text: "x".repeat(2000) } };

    assert.deepEqual(validateElements(expand(image)).errors, []);
  });

  it("replaces the reference to a text that no longer exists", () => {
    const deleted = { id: "t", type: "text", x: 0, y: 0, text: "old", isDeleted: true };
    const boundElements = [{ type: "text", id: "t" }];
    const [shape, text] = expand({ ...box, boundElements, label: { text: "API" } }, deleted);

    assert.deepEqual(shape.boundElements, [{ type: "text", id: text.id }]);
  });

  it("keeps the font size of a label between 8 and 100", () => {
    const points = [
      [0, 0],
      [100, 0],
    ];
    const sizeOf = (fontSize: number) =>
      expand({ id: "a", type: "arrow", x: 0, y: 0, points, label: { text: "go", fontSize } })[1]
        .fontSize;

    assert.equal(sizeOf(1e308), 100);
    assert.equal(sizeOf(0.001), 8);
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
