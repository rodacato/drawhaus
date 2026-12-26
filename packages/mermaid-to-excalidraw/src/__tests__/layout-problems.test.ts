import { describe, it } from "node:test";
import assert from "node:assert/strict";
// The build, because the worker is loaded from a file of its own.
import { layoutProblems, mermaidToElements } from "../../dist/node/index.js";

const box = (id: string, x: number, y: number, width = 100, height = 60, type = "rectangle") => ({
  id,
  type,
  x,
  y,
  width,
  height,
});
const arrow = (id: string, points: [number, number][], from?: string, to?: string) => ({
  id,
  type: "arrow",
  x: 0,
  y: 0,
  points,
  startBinding: from && { elementId: from },
  endBinding: to && { elementId: to },
});

describe("layout problems", () => {
  it("finds shapes that overlap, and not the ones that touch or are inside", () => {
    const elements = [
      box("group", -20, -20, 400, 200),
      box("a", 0, 0),
      box("b", 60, 30),
      box("beside", 160, 0),
      { ...box("deleted", 0, 0, 90, 50), isDeleted: true },
    ];

    assert.deepEqual(layoutProblems(elements), [{ kind: "overlap", ids: ["a", "b"] }]);
  });

  it("does not take the empty corners of a diamond for the diamond", () => {
    const corner = box("near", 90, 90);

    assert.deepEqual(layoutProblems([box("d", 0, 0, 100, 100, "diamond"), corner]), []);
    assert.equal(layoutProblems([box("d", 0, 0, 100, 100), box("near", 80, 80)]).length, 1);
  });

  it("finds text that is larger than its shape", () => {
    const text = (containerId: string, width: number) => ({
      ...box(`${containerId}:text`, 0, 0, width, 25, "text"),
      containerId,
    });
    const elements = [
      box("fits", 0, 0),
      text("fits", 90),
      box("small", 300, 0),
      text("small", 140),
    ];

    assert.deepEqual(layoutProblems(elements), [{ kind: "text-overflow", ids: ["small"] }]);
  });

  it("finds an arrow that goes through a shape, but not through the group that holds its end", () => {
    const elements = [
      box("group", -50, -20, 700, 100),
      box("a", 0, 0),
      box("middle", 200, 0),
      box("b", 400, 0),
      arrow("through", [[100, 30], [400, 30]], "a", "b"), // prettier-ignore
      arrow("around", [[50, 60], [50, 200], [450, 200], [450, 60]], "a", "b"), // prettier-ignore
    ];

    assert.deepEqual(layoutProblems(elements), [{ kind: "crossing", ids: ["through", "middle"] }]);
  });

  it("only tells about the elements that it is asked for", () => {
    const elements = [box("a", 0, 0), box("b", 60, 30), box("c", 500, 0), box("d", 560, 30)];

    assert.deepEqual(layoutProblems(elements, new Set(["d"])), [
      { kind: "overlap", ids: ["c", "d"] },
    ]);
  });

  for (const code of [
    "flowchart TD\n A[Start] --> B{Is it valid?}\n B -->|yes| C[Save]\n B -->|no| D[Reject]\n C --> E[(DB)]\n D --> H[End]\n A --> H",
    "flowchart LR\n subgraph F[Front]\n web --> store\n end\n subgraph B[Back]\n api --> db[(DB)]\n end\n store --> api\n web --> db",
    "sequenceDiagram\n A->>+B: hi\n B->>+C: ask\n A->>C: skip\n C-->>-B: r\n B-->>-A: ok\n Note over A,C: x",
    "classDiagram\n Animal <|-- Dog\n Animal <|-- Cat\n Owner --> Dog\n Dog : +int age",
    "erDiagram\n USER ||--o{ ORDER : places\n ORDER ||--|{ ITEM : has\n USER ||--o{ ITEM : likes",
    "timeline\n title H\n 2002 : LinkedIn\n 2004 : Facebook : Google",
    "mindmap\n root((R))\n  A\n   X\n  B",
  ]) {
    it(`says nothing about what the converter draws well: ${code.split("\n")[0]}`, async () => {
      assert.deepEqual(layoutProblems(await mermaidToElements(code)), []);
    });
  }

  it("stops on a board made to keep it busy", () => {
    const pile = Array.from({ length: 5_000 }, (_, i) => box(`r${i}`, i, i, 2_000 + i, 50));
    const before = performance.now();

    assert.ok(layoutProblems(pile).length <= 100);
    assert.ok(performance.now() - before < 1_000);
  });
});
