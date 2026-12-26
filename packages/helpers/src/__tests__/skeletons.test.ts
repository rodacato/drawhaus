import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { skeletonsToElements } from "../skeletons.js";
import { validateElements } from "../validator.js";

type El = Record<string, any>;
const convert = (...skeletons: El[]) => skeletonsToElements(skeletons) as El[];
const box = (id: string, x: number) => ({
  id,
  type: "rectangle",
  x,
  y: 0,
  width: 100,
  height: 60,
  label: { text: id },
});
const arrow = { type: "arrow", x: 100, y: 30, start: { id: "A" }, end: { id: "B" } };

describe("skeletonsToElements", () => {
  it("binds an arrow and its two shapes to each other", () => {
    const points = [
      [0, 0],
      [100, 0],
    ];
    const elements = convert(box("A", 0), box("B", 200), { ...arrow, id: "A_B", points });
    const byId = new Map(elements.map((el) => [el.id, el]));

    assert.equal(byId.get("A_B")!.startBinding.elementId, "A");
    assert.equal(byId.get("A_B")!.endBinding.elementId, "B");
    for (const id of ["A", "B"]) {
      assert.deepEqual(byId.get(id)!.boundElements, [
        { type: "arrow", id: "A_B" },
        { type: "text", id: `${id}:label` },
      ]);
    }
    assert.deepEqual(validateElements(elements).errors, []);
  });

  it("leaves an end loose when its shape does not exist", () => {
    const [line] = convert({ ...arrow, id: "x" });

    assert.deepEqual([line.startBinding, line.endBinding], [null, null]);
  });

  it("names an element without id after its text, whatever comes before it", () => {
    const message = (text: string) => ({ type: "arrow", x: 0, y: 0, label: { text } });
    const idOf = (elements: El[], text: string) =>
      elements.find((el) => el.text === text)!.containerId;

    const before = convert(message("login"), message("token"));
    const after = convert(message("hello"), message("login"), message("token"));

    assert.equal(idOf(before, "token"), idOf(after, "token"));
  });

  it("gives different ids to elements that ask for the same one", () => {
    const ids = convert(box("A", 0), box("A", 200)).map((el) => el.id);

    assert.equal(new Set(ids).size, 4);
  });

  it("places a centered text around its point", () => {
    const [text] = convert({ type: "text", x: 100, y: 10, text: "loop", textAlign: "center" });

    assert.equal(text.x + text.width / 2, 100);
    assert.equal(text.y, 10);
  });
});
