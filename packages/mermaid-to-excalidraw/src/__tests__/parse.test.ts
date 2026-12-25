import "./dom.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseMermaidToExcalidraw } from "../index.js";
import type { ExcalidrawElementSkeleton } from "../types.js";

async function parse(definition: string) {
  const { elements } = await parseMermaidToExcalidraw(definition);
  return {
    elements,
    arrows: elements.filter((e) => e.type === "arrow"),
    text: elements.map((e) => e.label?.text ?? e.text ?? "").join("\n"),
  };
}

const heads = (arrow: ExcalidrawElementSkeleton) => [arrow.startArrowhead, arrow.endArrowhead];

describe("parseMermaidToExcalidraw", () => {
  it("keeps every source and target of a flowchart edge joined with &", async () => {
    const { arrows, text } = await parse("flowchart LR\n A & B --> C & D");

    assert.equal(arrows.length, 4);
    for (const node of ["A", "B", "C", "D"]) assert.match(text, new RegExp(`^${node}$`, "m"));
  });

  it("keeps flowchart statements separated by semicolons", async () => {
    const { arrows } = await parse("graph TD; A-->B; B-->C;");

    assert.equal(arrows.length, 2);
  });

  it("keeps a node written with the @{ shape } syntax", async () => {
    const { arrows, text } = await parse(
      'flowchart LR\n A@{ shape: cyl, label: "Store" } --> B[Doc]',
    );

    assert.match(text, /Store/);
    assert.match(text, /Doc/);
    assert.equal(arrows.length, 1);
  });

  it("keeps the colors of a flowchart", async () => {
    const { elements } = await parse("flowchart LR\n A --> B\n style B fill:#00ff00");

    assert.ok(
      elements.some((e) => /^(#00ff00|#0f0|rgb\(0, ?255, ?0\))$/.test(e.backgroundColor ?? "")),
    );
  });

  it("keeps messages inside a sequence rect", async () => {
    const { text } = await parse(
      "sequenceDiagram\n rect rgb(0,255,0)\n A->>B: inside\n end\n B--)A: outside",
    );

    assert.match(text, /inside/);
    assert.match(text, /outside/);
  });

  it("ends only the lost messages of a sequence in a bar", async () => {
    const { arrows } = await parse(
      [
        "---\ntitle: Lost\n---\nsequenceDiagram",
        " autonumber",
        " A->>+B: sync",
        " Note over A,B: not-x a message: B-xA",
        " A-xB: lost; A--xB: lost and dashed",
        " loop retry",
        " A-xA: lost to self",
        " end",
        " B-->>-A: reply",
      ].join("\n"),
    );

    assert.deepEqual(
      arrows.map((a) => a.endArrowhead),
      ["arrow", "bar", "bar", "bar", "arrow"],
    );
  });

  it("keeps the note of a class", async () => {
    const { text } = await parse('classDiagram\n A --> B\n note for A "remember"');

    assert.match(text, /remember/);
  });

  it("keeps the note of a state", async () => {
    const { text } = await parse("stateDiagram-v2\n A --> B\n note right of A : remember");

    assert.match(text, /remember/);
  });

  it("gives each ER cardinality its own arrowhead that Excalidraw 0.18 can draw", async () => {
    const { arrows } = await parse("erDiagram\n A ||--o{ B : has\n C |o--|{ D : needs");

    assert.deepEqual(arrows.map(heads), [
      ["crowfoot_one", "crowfoot_many"],
      ["circle_outline", "crowfoot_one_or_many"],
    ]);
  });

  it("converts a mindmap to editable elements, not to an image", async () => {
    const { elements, text } = await parse("mindmap\n  root((Root))\n    Leaf");

    assert.ok(elements.every((e) => e.type !== "image"));
    assert.match(text, /Root/);
    assert.match(text, /Leaf/);
  });

  it("rejects a definition with a syntax error", async () => {
    await assert.rejects(parseMermaidToExcalidraw("flowchart LR\n A -->"));
  });
});
