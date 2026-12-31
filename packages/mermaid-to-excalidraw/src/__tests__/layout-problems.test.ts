import { describe, it } from "node:test";
import assert from "node:assert/strict";
// The build, because the worker is loaded from a file of its own.
import {
  editElements,
  graphToElements,
  layoutProblems,
  mermaidToElements,
} from "../../dist/node/index.js";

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

  it("finds letters that are too small, in a shape or on an arrow", () => {
    const text = (containerId: string, fontSize: number) => ({
      ...box(`${containerId}:text`, 0, 0, 40, 20, "text"),
      containerId,
      fontSize,
    });
    const elements = [
      box("a", 0, 0),
      text("a", 12),
      box("b", 300, 0),
      text("b", 16),
      arrow("a->b", [[100, 30], [300, 30]], "a", "b"), // prettier-ignore
      { ...text("a->b", 8), x: 180, y: 20 },
    ];

    assert.deepEqual(layoutProblems(elements), [
      { kind: "small-text", ids: ["a"] },
      { kind: "small-text", ids: ["a->b"] },
    ]);
  });

  it("says nothing about an arrow that passes the title of the group that it enters", async () => {
    const drawn = await graphToElements({
      nodes: [
        { id: "a", label: "Top" },
        { id: "b", label: "Bottom", group: "A group" },
      ],
      edges: [{ from: "a", to: "b" }],
    });

    assert.deepEqual(layoutProblems(drawn), []);
  });

  it("finds an arrow of others that goes through the title of a group", () => {
    const elements = [
      box("g", 200, 0, 200, 300),
      box("g__title", 250, 10, 100, 35),
      box("inside", 250, 150),
      box("p", 0, 0),
      box("q", 500, 0),
      arrow("p->q", [[100, 28], [500, 28]], "p", "q"), // prettier-ignore
    ];

    assert.deepEqual(layoutProblems(elements), [{ kind: "crossing", ids: ["p->q", "g__title"] }]);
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

  describe("the text of an arrow", () => {
    const textOf = (containerId: string, x: number, y: number, width = 100) => ({
      ...box(`${containerId}:text`, x, y, width, 25, "text"),
      containerId,
    });
    const row = [box("a", 0, 0), box("b", 400, 0), box("c", 0, 300), box("d", 400, 300)];
    const top = arrow("top", [[100, 30], [400, 30]], "a", "b"); // prettier-ignore
    const down = arrow("down", [[50, 60], [50, 300]], "a", "c"); // prettier-ignore

    it("is over the text of another arrow", () => {
      const bottom = arrow("bottom", [[100, 330], [400, 330]], "c", "d"); // prettier-ignore
      const texts = [textOf("top", 200, 160), textOf("bottom", 280, 170)];

      assert.deepEqual(layoutProblems([...row, top, bottom, ...texts]), [
        { kind: "label", ids: ["top", "bottom"] },
      ]);
    });

    it("is over a box, also one of its own ends", () => {
      const other = box("other", 220, 32);

      assert.deepEqual(layoutProblems([...row, other, top, textOf("top", 200, 18)]), [
        { kind: "label", ids: ["top", "other"] },
      ]);
      assert.deepEqual(layoutProblems([...row, top, textOf("top", 60, 18, 300)]), [
        { kind: "label", ids: ["top", "a"] },
      ]);
    });

    it("is over another arrow, and never over its own", () => {
      assert.deepEqual(layoutProblems([...row, down, top, textOf("top", 200, 18)]), []);
      assert.deepEqual(layoutProblems([...row, down, top, textOf("top", 0, 150)]), [
        { kind: "label", ids: ["top", "down"] },
      ]);
    });

    it("only counts when the arrow or what is under it is asked for", () => {
      const elements = [...row, down, top, textOf("top", 0, 150)];

      for (const id of ["top", "top:text", "down"]) {
        assert.equal(layoutProblems(elements, new Set([id])).length, 1, id);
      }
      assert.deepEqual(layoutProblems(elements, new Set(["d"])), []);
    });

    it("names first the text of the change, and the longest without one", () => {
      const bottom = arrow("bottom", [[100, 330], [400, 330]], "c", "d"); // prettier-ignore
      const elements = [
        ...row,
        top,
        bottom,
        textOf("top", 200, 160, 40),
        textOf("bottom", 180, 170, 160),
      ];
      const idsFor = (among?: string) =>
        layoutProblems(elements, among ? new Set([among]) : undefined).map(({ ids }) => ids);

      assert.deepEqual(idsFor("bottom"), [["bottom", "top"]]);
      assert.deepEqual(idsFor("top"), [["top", "bottom"]]);
      assert.deepEqual(idsFor(), [["bottom", "top"]]);
    });

    it("tells once about two texts that are also over the line of each other", () => {
      const near = arrow("near", [[50, 40], [450, 40]], "a", "b"); // prettier-ignore
      const elements = [
        ...row,
        top,
        near,
        textOf("top", 200, 18, 40),
        textOf("near", 180, 24, 160),
      ];

      assert.deepEqual(layoutProblems(elements), [{ kind: "label", ids: ["near", "top"] }]);
    });

    it("is over what a person drew without attaching it", () => {
      const free = arrow("free", [[250, 0], [250, 100]]); // prettier-ignore
      const words = box("words", 220, 20, 60, 25, "text");

      for (const drawn of [free, words]) {
        assert.deepEqual(layoutProblems([...row, top, drawn, textOf("top", 200, 18)]), [
          { kind: "label", ids: ["top", drawn.id] },
        ]);
      }
    });

    it("is over a box once, and not also over the text in it", () => {
      const inside = box("inside", 225, 40, 80, 20, "text");
      const other = box("other", 220, 32);

      assert.deepEqual(layoutProblems([...row, other, inside, top, textOf("top", 200, 22)]), [
        { kind: "label", ids: ["top", "other"] },
      ]);
    });

    it("counts on a large board, when it is the one of the change", () => {
      const last = 1_199;
      const at = (i: number) => [(i % 30) * 250, Math.floor(i / 30) * 200];
      const boxes = Array.from({ length: last + 1 }, (_, i) => box(`b${i}`, at(i)[0], at(i)[1]));
      const joined = boxes.slice(1).flatMap((_, i) => {
        const [x, y] = at(i + 1);
        const id = `a${i + 1}`;
        const line = arrow(id, [[x - 150, y + 30], [x, y + 30]], `b${i}`, `b${i + 1}`); // prettier-ignore
        return [
          line,
          i + 1 === last ? textOf(id, x - 275, y + 18, 400) : textOf(id, x - 95, y + 18, 40),
        ];
      });
      const found = layoutProblems([...boxes, ...joined], new Set([`a${last}`]));

      assert.ok(found.some(({ kind, ids }) => kind === "label" && ids[1] === `b${last}`));
    });

    it("can cross the border of a group", () => {
      const group = box("g", -20, -20, 260, 200);

      assert.deepEqual(layoutProblems([group, ...row, top, textOf("top", 200, 18)]), []);
    });

    it("counts when an edit makes it long, beside two other arrows", async () => {
      const drawn = await graphToElements({
        nodes: ["a", "b", "c", "t"].map((id) => ({ id, label: `Part ${id}` })),
        edges: ["a", "b", "c"].map((from) => ({ from, to: "t" })),
      });
      assert.deepEqual(layoutProblems(drawn), []);
      const { elements } = editElements(drawn, {
        change: [{ id: "b->t", label: "goes with a high priority" }],
      });

      assert.deepEqual(layoutProblems(elements), [
        { kind: "label", ids: ["b->t", "a->t"] },
        { kind: "label", ids: ["b->t", "c->t"] },
      ]);
    });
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
    "sequenceDiagram\n participant P as Person\n participant A as App\n P->>A: writes their address\n A->>A: checks that it exists\n A-->>P: starts the session",
    "stateDiagram-v2\n [*] --> Draft\n Draft --> Review: send\n Review --> Draft: reject\n Review --> Done: accept\n Done --> [*]",
    "flowchart TD\n a -->|yes| b\n a -->|no| c\n b -->|then| d\n c -->|then| d\n d -->|again| a",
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

  it("stops on a board made of arrows with a text", () => {
    const lines = Array.from({ length: 2_400 }, (_, i) => [
      arrow(`l${i}`, [[i, 0], [i + 9_000, 400]], "a", "b"), // prettier-ignore
      { ...box(`t${i}`, i * 200, 9_000, 100, 25, "text"), containerId: `l${i}` },
    ]).flat();
    const before = performance.now();

    layoutProblems([box("a", 0, -100), box("b", 9_000, 500), ...lines]);
    assert.ok(performance.now() - before < 1_000);
  });
});
