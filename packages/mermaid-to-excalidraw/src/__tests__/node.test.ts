import { describe, it } from "node:test";
import assert from "node:assert/strict";
// The build, because the worker is loaded from a file of its own.
import {
  graphToElements,
  layoutProblems,
  mermaidToElements,
  ConverterBusyError,
  DiagramCodeError,
} from "../../dist/node/index.js";

type El = Record<string, any>;
const fromMermaid = async (code: string) => (await mermaidToElements(code)) as El[];
const textIn = (elements: El[], id: string) => elements.find((el) => el.containerId === id)?.text;

function overlap(a: El, b: El): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe("mermaidToElements", () => {
  it("keeps the id of each node, with its text and its arrows", async () => {
    const elements = await fromMermaid("flowchart LR\n api[API Gateway] -->|asks| db[(Store)]");
    const [link] = elements.filter((el) => el.type === "arrow");

    assert.equal(textIn(elements, "api"), "API Gateway");
    assert.equal(textIn(elements, "db"), "Store");
    assert.equal(textIn(elements, link.id), "asks");
    assert.deepEqual([link.startBinding.elementId, link.endBinding.elementId], ["api", "db"]);
  });

  it("leaves the globals of the server alone", async () => {
    await mermaidToElements("sequenceDiagram\n A->>B: hi");

    assert.equal(typeof (globalThis as El).document, "undefined");
    assert.equal(typeof (globalThis as El).DOMParser, "undefined");
  });

  for (const [name, code, message] of [
    ["a type that is only an image", 'pie\n "Dogs": 3', /editable.*flowchart/],
    ["code with an error", "flowchart LR\n A[[[ -->", /not valid.*line 2/s],
    ["text that is not Mermaid", "hello", /not valid/],
    ["a diagram without content", "flowchart LR", /nothing to draw/],
  ] as const) {
    it(`rejects ${name}`, async () => {
      await assert.rejects(mermaidToElements(code), (error: Error) => {
        assert.ok(error instanceof DiagramCodeError);
        assert.match(error.message, message);
        return true;
      });
    });
  }

  for (const [type, code] of [
    ["flowchart", "flowchart LR\n subgraph S[x]\n A[a] -->|t| B((b))\n end\n A --> B"],
    ["sequence", "sequenceDiagram\n A->>+B: hi\n B-->>-A: ok\n loop x\n A->>B: hi\n end"],
    ["class", "classDiagram\n Animal <|-- Dog\n Animal : +int age\n Dog : +int age"],
    ["state", "stateDiagram-v2\n [*] --> A\n A --> B: go\n state C {\n D --> E\n }"],
    ["ER", "erDiagram\n USER ||--o{ ORDER : places\n USER { int id PK }\n ORDER { int id }"],
    ["mindmap", "mindmap\n root((R))\n  A\n   X\n  B\n   X"],
    ["gantt", "gantt\n title P\n section B\n Draw :a1, 2026-01-01, 10d"],
    ["timeline", "timeline\n title H\n 2002 : LinkedIn\n 2004 : Facebook : Google"],
    ["quadrant", "quadrantChart\n x-axis Low --> High\n Camp A: [0.3, 0.6]"],
  ] as const) {
    it(`gives the same ids to the same ${type} diagram`, async () => {
      const [first, second] = [await fromMermaid(code), await fromMermaid(code)];

      assert.deepEqual(
        first.map((el) => el.id),
        second.map((el) => el.id),
      );
      assert.equal(new Set(first.map((el) => el.id)).size, first.length);
    });
  }

  it("keeps the ids of the elements that were there when the code grows", async () => {
    const idsOf = async (code: string) => (await fromMermaid(code)).map((el) => el.id);
    for (const [before, after] of [
      ["erDiagram\n USER { int id }", "erDiagram\n ORG { int id }\n USER { int id }"],
      ["mindmap\n root\n  B", "mindmap\n root\n  A\n  B"],
      ["stateDiagram-v2\n A --> B", "stateDiagram-v2\n X --> A\n A --> B"],
      [
        "classDiagram\n class Dog {\n +int age\n }",
        "classDiagram\n class Cat {\n +int age\n }\n class Dog {\n +int age\n }",
      ],
    ]) {
      const kept = new Set(await idsOf(after));
      const lost = (await idsOf(before)).filter((id) => !kept.has(id));
      assert.deepEqual(lost, [], after);
    }
  });

  it("keeps the relations of a class bound to its boxes", async () => {
    const elements = await fromMermaid("classDiagram\n Animal <|-- AuthenticationService");
    const relation = elements.find((el) => el.type === "arrow")!;
    const ends = [relation.startBinding.elementId, relation.endBinding.elementId];

    for (const id of ends) assert.ok(elements.some((el) => el.id === id));
  });

  for (const preamble of [
    "---\ntitle: T\n---\n",
    '%%{init: {\n "theme": "dark"\n}}%%\n',
    "%% note\n",
  ]) {
    it(`draws a mindmap after ${JSON.stringify(preamble)}`, async () => {
      const elements = await fromMermaid(`${preamble}mindmap\n root((R))\n  A`);

      assert.deepEqual(elements.map((el) => el.text).filter(Boolean), ["R", "A"]);
    });
  }

  it("refuses a diagram with more elements than a scene can have", async () => {
    await assert.rejects(mermaidToElements(`mindmap\n r\n${"  a\n".repeat(2_000)}`), /too large/);
  });

  it("refuses new diagrams when too many wait", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => mermaidToElements("flowchart LR\n A --> B")),
    );

    const refused = results.filter((result) => result.status === "rejected");
    assert.equal(refused.length, 2);
    assert.ok(refused.every(({ reason }) => reason instanceof ConverterBusyError));
    await mermaidToElements("flowchart LR\n A --> B");
  });

  it("stops a diagram that takes too long, and draws the next one", async () => {
    const chain = Array.from({ length: 400 }, (_, i) => ` n${i} --> n${i + 1}`);
    const large = ["flowchart LR", ...chain].join("\n");
    const [slow, next] = await Promise.allSettled([
      mermaidToElements(large, { timeoutMs: 1 }),
      mermaidToElements("flowchart LR\n A --> B"),
    ]);

    assert.equal(slow.status, "rejected");
    assert.equal(next.status, "fulfilled");
  });
});

describe("graphToElements", () => {
  const graph = {
    nodes: [
      { id: "web", label: "Web app", kind: "frontend" as const },
      { id: "end", label: 'API "v1" #1 `x` <b>\nsecond line', group: "Server; side" },
      { id: "db.main", label: "Is it 100% [ready]?", kind: "decision" as const },
    ],
    edges: [
      { from: "web", to: "end", label: "POST /login | retry" },
      { from: "web", to: "end" },
      { from: "end", to: "db.main" },
    ],
  };

  it("keeps the ids and the text of the client, even when Mermaid would read them", async () => {
    const elements = (await graphToElements(graph)) as El[];
    const texts = elements.map((el) => el.text).filter(Boolean);

    assert.equal(textIn(elements, "web"), "Web app");
    assert.equal(textIn(elements, "end"), 'API "v1" #1 `x` <b>\nsecond line');
    assert.equal(textIn(elements, "db.main")!.replaceAll("\n", " "), "Is it 100% [ready]?");
    assert.ok(texts.includes("Server; side"));
    assert.ok(texts.includes("POST /login | retry"));
    assert.equal(elements.filter((el) => el.type === "arrow").length, 3);
  });

  it("gives the same elements for the same graph", async () => {
    assert.deepEqual(await graphToElements(graph), await graphToElements(graph));
  });

  it("does not put a node over another", async () => {
    const nodes = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, label: `Service ${i}` }));
    const edges = nodes.slice(1).map(({ id }, i) => ({ from: `n${Math.floor(i / 3)}`, to: id }));
    const elements = (await graphToElements({ nodes, edges })) as El[];
    const shapes = elements.filter((el) => el.type === "rectangle");

    assert.equal(shapes.length, 30);
    for (const [i, a] of shapes.entries()) {
      for (const b of shapes.slice(i + 1)) assert.ok(!overlap(a, b), `${a.id} is over ${b.id}`);
    }
  });

  for (const direction of ["LR", "TB"] as const) {
    it(`keeps a decision with a long word away from its neighbors (${direction})`, async () => {
      const elements = (await graphToElements({
        direction,
        nodes: [
          { id: "a", label: "Request" },
          { id: "b", label: "has_valid_enterprise_subscription?", kind: "decision" },
          { id: "c", label: "Continue" },
          { id: "d", label: "Stop" },
        ],
        edges: [
          { from: "a", to: "b" },
          { from: "b", to: "c" },
          { from: "b", to: "d" },
        ],
      })) as El[];
      const decision = elements.find((el) => el.id === "b")!;

      assert.equal(textIn(elements, "b"), "has_valid_enterprise_subscription?");
      for (const id of ["a", "c", "d"]) {
        assert.ok(
          !overlap(
            decision,
            elements.find((el) => el.id === id)!,
          ),
          id,
        );
      }
    });
  }

  it("keeps text that looks like an icon", async () => {
    const elements = await graphToElements({
      nodes: [
        { id: "a", label: "Deploy fa:fa-cloud now" },
        { id: "b", label: "fab:fa-github" },
      ],
      edges: [],
    });

    assert.equal(textIn(elements as El[], "a")!.replaceAll("\n", " "), "Deploy fa:fa-cloud now");
    assert.equal(textIn(elements as El[], "b"), "fab:fa-github");
  });

  it("draws the largest graph that the API accepts", async () => {
    const nodes = Array.from({ length: 300 }, (_, i) => ({
      id: `n${i}`,
      label: "Does it (really) work? ".repeat(13),
    }));
    const edges = Array.from({ length: 299 }, (_, i) => ({ from: `n${i >> 2}`, to: `n${i + 1}` }));

    assert.ok((await graphToElements({ nodes, edges })).length > 600);
  });

  it("puts a detail and a code under the label, in the same group and inside the box", async () => {
    const code =
      '{\n  "type": "enter",\n\t"long": "a line that is wider than where a label breaks"\n}';
    const elements = (await graphToElements({
      nodes: [
        { id: "a", label: "Builds it", detail: "buildPayload()", kind: "backend", group: "G" },
        { id: "b", label: "JSON", code },
        { id: "c", label: "Plain" },
      ],
      edges: [{ from: "a", to: "b", label: "makes" }],
    })) as El[];
    const get = (id: string) => elements.find((el) => el.id === id)!;

    assert.equal(textIn(elements, "a"), "Builds it");
    assert.equal(get("a:detail").text, "buildPayload()");
    assert.equal(get("b:code").text, code.replaceAll("\t", "  "));
    assert.equal(get("b:code").textAlign, "left");
    assert.equal(get("a").customData.kind, "backend");
    for (const [box, part] of [
      ["a", "a:detail"],
      ["b", "b:code"],
    ]) {
      // prettier-ignore
      const [outer, inner, label] = [get(box), get(part), get(`${box}:label`)];
      assert.deepEqual(inner.groupIds, outer.groupIds);
      assert.ok(inner.x >= outer.x && inner.x + inner.width <= outer.x + outer.width);
      assert.ok(inner.y >= label.y + label.height);
      assert.ok(inner.y + inner.height <= outer.y + outer.height);
    }
    assert.deepEqual(get("c").groupIds ?? [], []);
    assert.deepEqual(layoutProblems(elements), []);
  });

  it("breaks a long path, and gives wide characters the room that they take", async () => {
    const path = "packages/mermaid-to-excalidraw/src/node/edit/participants-and-more.ts";
    const elements = (await graphToElements({
      nodes: [
        { id: "a", label: "File", detail: path },
        { id: "b", label: "JSON", code: "漢".repeat(40) },
      ],
      edges: [],
    })) as El[];
    const get = (id: string) => elements.find((el) => el.id === id)!;

    assert.equal(get("a:detail").text.replaceAll("\n", ""), path);
    assert.match(get("a:detail").text, /[/-]\n/);
    assert.ok(get("a").width < 320, `${get("a").width}`);
    assert.ok(get("b").width >= 40 * 16);
  });

  it("refuses a detail with a code, and any of them in a decision", async () => {
    const draw = (node: object) =>
      graphToElements({ nodes: [{ id: "a", label: "A", ...node }], edges: [] });

    await assert.rejects(draw({ detail: "x", code: "y" }), /Send one of them/);
    await assert.rejects(draw({ detail: "x", kind: "decision" }), /cannot hold a detail/);
  });

  it("puts the notes beside their shapes and moves nothing else", async () => {
    const plain = {
      direction: "LR" as const,
      nodes: [
        { id: "a", label: "First", group: "G" },
        { id: "b", label: "Second", detail: "second.ts", group: "G" },
        { id: "c", label: "Third" },
      ],
      edges: [
        { from: "a", to: "b", label: "calls" },
        { from: "b", to: "c" },
      ],
    };
    const text = "Its answers are not saved, so a retry starts again";
    const notes = [
      { id: "n1", about: "b", text },
      { id: "n2", about: "c", text: "Who owns it?" },
    ];
    const before = (await graphToElements(plain)) as El[];
    const elements = (await graphToElements({ ...plain, notes })) as El[];
    const get = (id: string) => elements.find((el) => el.id === id)!;

    for (const id of ["a", "b", "c"]) {
      const { x, y } = before.find((el) => el.id === id)!;
      assert.deepEqual([get(id).x, get(id).y], [x, y]);
    }
    assert.equal(get("n1").type, "stickynote");
    assert.equal(textIn(elements, "n1")!.replaceAll("\n", " "), text);
    const tie = get("n1->b");
    assert.deepEqual([tie.startBinding.elementId, tie.endBinding.elementId], ["n1", "b"]);
    assert.deepEqual([tie.strokeStyle, tie.endArrowhead], ["dashed", null]);
    const [note, group] = [get("n1"), get("group:G")];
    assert.ok(note.y + note.height <= group.y + group.height);
    assert.deepEqual(layoutProblems(elements), []);
  });

  it("refuses a note about nothing, or with the id of a node", async () => {
    const draw = (note: object) =>
      graphToElements({ ...graph, notes: [{ id: "n", about: "web", text: "x", ...note }] });

    await assert.rejects(draw({ about: "ghost" }), /about "ghost", which is not a node/);
    await assert.rejects(draw({ id: "end" }), /Two shapes have the id "end"/);
  });

  it("names the node that an edge does not find", async () => {
    const edges = [{ from: "web", to: "ghost" }];

    await assert.rejects(graphToElements({ ...graph, edges }), /"ghost"/);
    await assert.rejects(
      graphToElements({ nodes: [graph.nodes[0], graph.nodes[0]], edges: [] }),
      /Two nodes have the id "web"/,
    );
  });
});
