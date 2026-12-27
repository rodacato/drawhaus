import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { layoutGraph } from "../layout.js";

describe("layoutGraph", () => {
  it("positions nodes without overlap", () => {
    const nodes = [
      { id: "A", width: 100, height: 50 },
      { id: "B", width: 100, height: 50 },
    ];
    const edges = [{ source: "A", target: "B" }];

    const result = layoutGraph(nodes, edges);

    const posA = result.nodes.get("A")!;
    const posB = result.nodes.get("B")!;

    assert.ok(posA, "Node A should have a position");
    assert.ok(posB, "Node B should have a position");

    // B should be below A in TB layout
    assert.ok(posB.y > posA.y + posA.height, "B should be below A");
    assert.equal(posA.width, 100);
    assert.equal(posA.height, 50);
  });

  it("produces edge positions", () => {
    const nodes = [
      { id: "A", width: 100, height: 50 },
      { id: "B", width: 100, height: 50 },
    ];
    const edges = [{ source: "A", target: "B", id: "e1" }];

    const result = layoutGraph(nodes, edges);

    const edgePos = result.edges.get("e1");
    assert.ok(edgePos, "Edge e1 should have a position");
    assert.ok(edgePos.points.length >= 2, "Edge should have at least 2 points");
  });

  it("supports LR direction", () => {
    const nodes = [
      { id: "A", width: 100, height: 50 },
      { id: "B", width: 100, height: 50 },
    ];
    const edges = [{ source: "A", target: "B" }];

    const result = layoutGraph(nodes, edges, "LR");

    const posA = result.nodes.get("A")!;
    const posB = result.nodes.get("B")!;

    // B should be to the right of A in LR layout
    assert.ok(posB.x > posA.x + posA.width, "B should be to the right of A");
  });

  it("handles nodes without edges", () => {
    const nodes = [
      { id: "A", width: 100, height: 50 },
      { id: "B", width: 100, height: 50 },
    ];

    const result = layoutGraph(nodes, []);

    assert.ok(result.nodes.get("A"), "Node A should have a position");
    assert.ok(result.nodes.get("B"), "Node B should have a position");
  });

  it("respects custom spacing", () => {
    const nodes = [
      { id: "A", width: 100, height: 50 },
      { id: "B", width: 100, height: 50 },
    ];
    const edges = [{ source: "A", target: "B" }];

    const tight = layoutGraph(nodes, edges, "TB", 20, 40);
    const wide = layoutGraph(nodes, edges, "TB", 200, 300);

    const tightGap =
      tight.nodes.get("B")!.y - (tight.nodes.get("A")!.y + tight.nodes.get("A")!.height);
    const wideGap = wide.nodes.get("B")!.y - (wide.nodes.get("A")!.y + wide.nodes.get("A")!.height);

    assert.ok(wideGap > tightGap, "Wider spacing should produce larger gaps");
  });

  it("handles complex graphs", () => {
    const nodes = [
      { id: "A", width: 100, height: 50 },
      { id: "B", width: 120, height: 60 },
      { id: "C", width: 80, height: 40 },
      { id: "D", width: 100, height: 50 },
    ];
    const edges = [
      { source: "A", target: "B", id: "e1" },
      { source: "A", target: "C", id: "e2" },
      { source: "B", target: "D", id: "e3" },
      { source: "C", target: "D", id: "e4" },
    ];

    const result = layoutGraph(nodes, edges);

    assert.equal(result.nodes.size, 4);
    assert.equal(result.edges.size, 4);

    // No overlapping nodes
    const positions = Array.from(result.nodes.values());
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const a = positions[i];
        const b = positions[j];
        const overlaps =
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y;
        assert.ok(!overlaps, `Nodes ${i} and ${j} should not overlap`);
      }
    }
  });

  for (const direction of ["TB", "LR"] as const) {
    it(`keeps siblings in the order they were declared, in ${direction}`, () => {
      const names = ["first", "second", "third"];
      const nodes = ["root", ...names, "end"].map((id) => ({ id, width: 100, height: 50 }));
      const edges = names.flatMap((id) => [
        { source: "root", target: id },
        { source: id, target: "end" },
      ]);

      const { nodes: placed } = layoutGraph(nodes, edges, direction);

      const side = direction === "TB" ? "x" : "y";
      const sides = names.map((id) => placed.get(id)![side]);
      assert.deepEqual(
        sides,
        [...sides].sort((a, b) => a - b),
      );
    });
  }

  it("does not let a long edge swap the siblings beside it", () => {
    const nodes = ["n0", "n1", "n2", "n3"].map((id) => ({ id, width: 100, height: 50 }));
    const edges = [
      { source: "n0", target: "n1" },
      { source: "n1", target: "n2" },
      { source: "n1", target: "n3" },
      { source: "n0", target: "n2" },
    ];

    const { nodes: placed } = layoutGraph(nodes, edges);

    assert.ok(placed.get("n2")!.x < placed.get("n3")!.x);
  });

  type Drawn = { x: number; y: number; width: number; height: number };
  const holds = (outer: Drawn, inner: Drawn) =>
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height;
  const areApart = (a: Drawn, b: Drawn) =>
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

  for (const [name, ids, joined, nested] of [
    [
      "that dagre gives no single order",
      "c0_0 c0_1 c1_0 c1_1 c1_3 c2_0 c2_2 c2_3 c4_0 c4_1 c4_2 c4_3 c6_0 c6_1 c6_3 c7_0 c7_1 c7_2 c7_3 c8_0 c8_1 c8_2 c8_3 c9_1 c9_2 c9_3",
      "c8_3>c0_0 c6_3>c4_2 c9_1>c2_0 c0_0>c6_0 c1_1>c9_3 c9_1>c1_3 c9_3>c8_0 c7_0>c0_1 c6_1>c7_2 c4_1>c8_1 c4_2>c0_1 c4_3>c2_0 c7_3>c8_3 c7_0>c2_3 c4_0>c9_2 c4_1>c1_0 c8_2>c7_3 c7_2>c8_0 c2_3>c4_1 c8_0>c4_2",
      {},
    ],
    [
      "in another one, with a border that dagre bends",
      "c0_0:67 c0_1:95 c0_2:143 c1_0:157 c1_1:128 c1_2:131 c2_0:173 c2_1:143 c3_1:60 c4_0:120 c4_1:166 c4_2:123 c5_0:140 c5_1:171 c5_2:157",
      "c3_1>c1_2 c2_1>c4_2* c0_2>c2_1 c4_2>c0_1 c1_0>c4_1 c3_1>c5_0 c4_2>c1_0 c3_1>c0_0 c1_1>c1_2 c5_2>c1_1 c0_1>c5_1 c2_1>c1_2",
      { P2: "P1", P4: "P3", P5: "P1" },
    ],
    [
      "and labels that move with them",
      "c0_0:111 c0_1:75 c0_2:131 c1_0:147 c1_1:102 c1_2:102 c1_3:111 c2_0:79 c2_1:156 c2_2:114 c3_0:149 c3_1:124 c3_2:95 c3_3:115",
      "c1_3>c3_3* c2_0>c3_2* c1_2>c2_2* c2_1>c1_0* c0_2>c3_2* c2_2>c3_3* c3_2>c1_3* c2_1>c3_2* c3_2>c3_1* c1_2>c3_1* c3_0>c0_1* c2_0>c0_0*",
      { P2: "P1" },
    ],
  ] as [string, string, string, Record<string, string>][]) {
    it(`keeps every element inside its own container, with containers ${name}`, () => {
      const nodes = ids.split(" ").map((one) => {
        const [id, width = "100"] = one.split(":");
        return { id, width: Number(width), height: 40 };
      });
      const edges = joined.split(" ").map((one) => {
        const [source, target] = one.split(/[>*]/);
        return { source, target, ...(one.endsWith("*") && { width: 60, height: 25 }) };
      });
      const parents = new Map([
        ...nodes.map(({ id }): [string, string] => [id, `P${id[1]}`]),
        ...Object.entries(nested),
      ]);
      const around = (id: string): string[] => {
        const parent = parents.get(id);
        return parent ? [parent, ...around(parent)] : [];
      };

      const { nodes: placed, edges: routes } = layoutGraph(nodes, edges, "TB", 60, 80, parents);

      for (const [id, box] of placed) {
        for (const [other, its] of placed) {
          if (id === other || around(other).includes(id)) continue;
          if (around(id).includes(other)) assert.ok(holds(its, box), `${id} is in ${other}`);
          else assert.ok(areApart(box, its), `${id} is not over ${other}`);
        }
      }
      for (const { points, labelAt } of routes.values()) {
        assert.ok(points.every(({ x, y }) => Number.isFinite(x + y)));
        const isOnArrow = !labelAt || points.some(({ x }) => Math.abs(x - labelAt.x) < 0.01);
        assert.ok(isOnArrow, "the label is on its arrow");
      }
    });
  }
});
