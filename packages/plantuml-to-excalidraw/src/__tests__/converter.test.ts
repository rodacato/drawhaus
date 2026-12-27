import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { arrangeContainers, bundleRelations } from "../converter/containers.js";
import { parsePlantUMLToExcalidraw, PlantUMLUnsupportedError } from "../index.js";

describe("parsePlantUMLToExcalidraw", () => {
  test("returns empty elements for empty input", () => {
    const result = parsePlantUMLToExcalidraw("");
    assert.deepEqual(result.elements, []);
    assert.equal(result.diagramType, "unknown");
  });

  test("returns empty elements for whitespace-only input", () => {
    const result = parsePlantUMLToExcalidraw("   \n  \n  ");
    assert.deepEqual(result.elements, []);
  });

  test("converts a single class to excalidraw elements", () => {
    const code = "@startuml\nclass User {\n  +name: String\n}\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    assert.equal(result.diagramType, "class");
    assert.ok(result.elements.length > 0);

    // Should contain at least a rectangle (class box) and text elements
    const types = result.elements.map((e) => e.type);
    assert.ok(types.includes("rectangle"), "should have a rectangle for the class box");
    assert.ok(types.includes("text"), "should have text elements for name/members");
  });

  test("generates deterministic element IDs across calls", () => {
    const code = "@startuml\nclass Foo\n@enduml";
    const result1 = parsePlantUMLToExcalidraw(code);
    const result2 = parsePlantUMLToExcalidraw(code);

    // IDs contain a counter that resets — the counter part should match
    const id1 = result1.elements[0].id as string;
    const id2 = result2.elements[0].id as string;
    // Both should start with plantuml_ and have counter _1
    assert.ok(id1.startsWith("plantuml_"));
    assert.ok(id2.startsWith("plantuml_"));
    // Counter part (after last _) should be the same
    assert.equal(id1.split("_").pop(), id2.split("_").pop());
  });

  test("renders class with attributes and methods", () => {
    const code = `@startuml
class User {
  +name: String
  -email: String
  +getName(): String
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text").map((e) => e.text as string);

    assert.ok(
      texts.some((t) => t.includes("User")),
      "should have class name",
    );
    assert.ok(
      texts.some((t) => t.includes("name")),
      "should have attribute",
    );
    assert.ok(
      texts.some((t) => t.includes("getName")),
      "should have method",
    );
  });

  test("renders interface with dashed border style", () => {
    const code = "@startuml\ninterface Serializable {\n  +serialize(): String\n}\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.ok(rects.length > 0);
    assert.equal(rects[0].strokeStyle, "dashed");
  });

  test("renders enum with proper stereotype", () => {
    const code = "@startuml\nenum Color {\n  RED\n  GREEN\n  BLUE\n}\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text").map((e) => e.text as string);

    assert.ok(texts.some((t) => t.includes("«enumeration»")));
    assert.ok(texts.some((t) => t === "RED"));
  });

  test("renders relations as arrows", () => {
    const code = `@startuml
class Animal
class Dog
Dog --|> Animal
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
    assert.equal(arrows[0].endArrowhead, "triangle");
    assert.equal(arrows[0].strokeStyle, "solid");
  });

  test("renders implementation relation as dashed arrow with triangle", () => {
    const code = `@startuml
interface IAnimal
class Dog
Dog ..|> IAnimal
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
    assert.equal(arrows[0].endArrowhead, "triangle");
    assert.equal(arrows[0].strokeStyle, "dashed");
  });

  test("renders composition relation as arrow with diamond", () => {
    const code = `@startuml
class Car
class Engine
Car *-- Engine
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
    // composition: diamond on one end
    const arrow = arrows[0];
    const hasDiamond = arrow.startArrowhead === "diamond" || arrow.endArrowhead === "diamond";
    assert.ok(hasDiamond, "composition should have a diamond arrowhead");
  });

  test("renders multiple classes with proper layout", () => {
    const code = `@startuml
class A
class B
class C
A --> B
B --> C
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 3);

    // Each class should have a distinct position
    const positions = rects.map((r) => ({ x: r.x, y: r.y }));
    const uniquePositions = new Set(positions.map((p) => `${p.x},${p.y}`));
    assert.equal(uniquePositions.size, 3, "each class should have a unique position");
  });

  test("parses sequence diagram successfully", () => {
    const code = "@startuml\nAlice -> Bob: hello\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "sequence");
    assert.ok(result.elements.length > 0);
  });

  test("includes separator lines between sections", () => {
    const code = `@startuml
class Foo {
  +attr: String
  +method(): void
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const lines = result.elements.filter((e) => e.type === "line");
    assert.ok(lines.length >= 1, "should have separator lines between header/attrs/methods");
  });
});

// ── Object Diagram Converter Tests ──────────────────────────────

describe("parsePlantUMLToExcalidraw - object diagrams", () => {
  test("converts a simple object to rectangle + text", () => {
    const code = `@startuml
object user {
  name = "Alice"
  id = 123
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "object");
    assert.ok(result.elements.length > 0);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 1);

    const texts = result.elements.filter((e) => e.type === "text");
    assert.ok(texts.length >= 3); // header + 2 fields
  });

  test("renders object with instanceOf in header", () => {
    const code = "@startuml\nobject bob : Person\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text");
    const headerText = texts.find((t) => typeof t.text === "string" && t.text.includes("Person"));
    assert.ok(headerText, "header should show instanceOf type");
  });

  test("converts a map with key-value entries", () => {
    const code = `@startuml
map CapitalCity {
  UK => London
  USA => Washington
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text");
    const mapEntry = texts.find((t) => typeof t.text === "string" && t.text.includes("=>"));
    assert.ok(mapEntry, "should render map entries with => separator");
  });

  test("renders relations between objects as arrows", () => {
    const code = "@startuml\nobject a\nobject b\na --> b : owns\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
  });

  test("multiple objects have unique positions", () => {
    const code = "@startuml\nobject a\nobject b\nobject c\na --> b\nb --> c\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 3);
    const positions = new Set(rects.map((r) => `${r.x},${r.y}`));
    assert.equal(positions.size, 3);
  });
});

// ── Use Case Diagram Converter Tests ────────────────────────────

describe("parsePlantUMLToExcalidraw - use case diagrams", () => {
  test("converts actor to rectangle with actor stereotype", () => {
    const code = "@startuml\nactor User\nusecase Login\nUser --> Login\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "usecase");

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.ok(rects.length >= 1, "actors render as rectangles");

    const texts = result.elements.filter((e) => e.type === "text");
    const actorLabel = texts.find((t) => typeof t.text === "string" && t.text.includes("actor"));
    assert.ok(actorLabel, "actor should have «actor» stereotype text");
  });

  test("converts use case to ellipse", () => {
    const code = "@startuml\nactor User\nusecase Login\nUser --> Login\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const ellipses = result.elements.filter((e) => e.type === "ellipse");
    assert.equal(ellipses.length, 1);
  });

  test("renders directed relation as arrow", () => {
    const code = "@startuml\nactor User\nusecase Login\nUser --> Login\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
    assert.equal(arrows[0].endArrowhead, "arrow");
  });

  test("include relation has dashed style and label", () => {
    const code = "@startuml\nusecase Login\nusecase Auth\nLogin ..> Auth : <<include>>\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
    assert.equal(arrows[0].strokeStyle, "dashed");
  });

  test("boundary renders as dashed rectangle", () => {
    const code = `@startuml
actor User
rectangle System {
  usecase Login
}
User --> Login
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const dashedRects = result.elements.filter(
      (e) => e.type === "rectangle" && e.strokeStyle === "dashed",
    );
    assert.ok(dashedRects.length >= 1, "boundary should be a dashed rectangle");
  });

  test("multiple actors and use cases have unique positions", () => {
    const code = `@startuml
actor User
actor Admin
usecase Login
usecase Dashboard
User --> Login
Admin --> Dashboard
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    const ellipses = result.elements.filter((e) => e.type === "ellipse");
    const all = [...rects, ...ellipses];
    const positions = new Set(all.map((e) => `${e.x},${e.y}`));
    assert.equal(positions.size, all.length, "all elements should have unique positions");
  });
});

// ── State Diagram Converter Tests ───────────────────────────────

describe("parsePlantUMLToExcalidraw - state diagrams", () => {
  test("converts simple state machine", () => {
    const code = `@startuml
[*] --> Idle
Idle --> Processing : start
Processing --> [*]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "state");
    assert.ok(result.elements.length > 0);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 2, "Idle and Processing as rounded rectangles");

    const ellipses = result.elements.filter((e) => e.type === "ellipse");
    assert.equal(ellipses.length, 2, "two [*] pseudo-states as ellipses");

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 3, "three transitions");
  });

  test("states have rounded corners", () => {
    const code = "@startuml\n[*] --> Active\nActive --> [*]\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.ok(rects.length >= 1);
    assert.ok(rects[0].roundness !== null, "state should have roundness");
  });

  test("pseudo-states render as filled ellipses", () => {
    const code = "@startuml\n[*] --> Active\nActive --> [*]\n@enduml";
    const result = parsePlantUMLToExcalidraw(code);

    const ellipses = result.elements.filter((e) => e.type === "ellipse");
    assert.ok(ellipses.length >= 1);
    assert.ok(ellipses[0].backgroundColor !== "transparent", "pseudo-state should be filled");
  });

  test("transition labels are rendered", () => {
    const code = `@startuml
[*] --> Idle
Idle --> Processing : begin work
Processing --> [*]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    const labeled = arrows.find((a) => a.label && (a.label as any).text === "begin work");
    assert.ok(labeled, "should have arrow with transition label");
  });

  test("states with labels use display name", () => {
    const code = `@startuml
state "Not Started" as NS
[*] --> NS
NS --> [*]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text");
    const label = texts.find((t) => t.text === "Not Started");
    assert.ok(label, "should display the label text, not the alias");
  });

  test("composite state renders container + inner elements", () => {
    const code = `@startuml
[*] --> Active
state Active {
  [*] --> Running
  Running --> Paused : pause
  Paused --> Running : resume
  Running --> [*]
}
Active --> [*]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    // Outer container + inner states
    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.ok(rects.length >= 3, "container rect + Running + Paused");

    // The first rect should be the composite (largest)
    const largest = rects.reduce((a, b) =>
      (a.width as number) * (a.height as number) > (b.width as number) * (b.height as number)
        ? a
        : b,
    );
    assert.ok((largest.width as number) > 200, "composite state should be large");

    // Inner pseudo-states
    const ellipses = result.elements.filter((e) => e.type === "ellipse");
    assert.ok(ellipses.length >= 2, "should have pseudo-states for inner [*]");
  });

  test("multiple states have unique positions", () => {
    const code = `@startuml
[*] --> A
A --> B
B --> C
C --> [*]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 3);
    const positions = new Set(rects.map((r) => `${r.x},${r.y}`));
    assert.equal(positions.size, 3, "each state should have a unique position");
  });

  test("state description is rendered", () => {
    const code = `@startuml
state Idle : waiting for input
[*] --> Idle
Idle --> [*]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text");
    const desc = texts.find((t) => t.text === "waiting for input");
    assert.ok(desc, "should render state description");
  });
});

// ── Component Diagram Converter Tests ───────────────────────────

describe("parsePlantUMLToExcalidraw - component diagrams", () => {
  test("converts basic components with relations", () => {
    const code = `@startuml
[Web App] --> [API]
[API] --> [Database]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "component");

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 3, "three component rectangles");

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 2, "two relation arrows");
  });

  test("renders container as background rectangle", () => {
    const code = `@startuml
package "Backend" {
  [Controller] --> [Service]
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    // 1 container + 2 component rects
    assert.ok(rects.length >= 3, "should have container + component rectangles");

    const texts = result.elements.filter((e) => e.type === "text");
    const containerLabel = texts.find(
      (t) => typeof t.text === "string" && t.text.includes("Backend"),
    );
    assert.ok(containerLabel, "should render container label");
  });

  test("container rectangle is larger than children", () => {
    const code = `@startuml
package "API" {
  [Handler]
  [Service]
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    const largest = rects.reduce((a, b) =>
      (a.width as number) * (a.height as number) > (b.width as number) * (b.height as number)
        ? a
        : b,
    );
    assert.ok(
      (largest.width as number) > 150,
      "container should be larger than individual components",
    );
  });

  test("dependency relation uses dashed style", () => {
    const code = `@startuml
[App] ..> [Config] : uses
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
    assert.equal(arrows[0].strokeStyle, "dashed");
  });

  test("relation labels are rendered", () => {
    const code = `@startuml
[App] --> [DB] : JDBC
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    const labeled = arrows.find((a) => a.label && (a.label as any).text === "JDBC");
    assert.ok(labeled, "should have arrow with label");
  });

  test("nested containers render correctly", () => {
    const code = `@startuml
cloud "AWS" {
  node "EC2" {
    [App Server]
  }
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.ok(rects.length >= 3, "outer cloud + inner node + component");

    const texts = result.elements.filter((e) => e.type === "text");
    assert.ok(texts.some((t) => typeof t.text === "string" && t.text.includes("cloud")));
    assert.ok(texts.some((t) => typeof t.text === "string" && t.text.includes("node")));
  });

  test("components have unique positions", () => {
    const code = `@startuml
[A] --> [B]
[B] --> [C]
[C] --> [D]
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 4);
    const positions = new Set(rects.map((r) => `${r.x},${r.y}`));
    assert.equal(positions.size, 4, "each component should have a unique position");
  });
});

// ── Deployment Diagram Converter Tests ──────────────────────────

describe("parsePlantUMLToExcalidraw - deployment diagrams", () => {
  test("converts simple deployment nodes", () => {
    const code = `@startuml
artifact app
artifact db
app --> db
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "deployment");
    assert.ok(result.elements.length > 0);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 2, "two node rectangles");

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1, "one relation arrow");
  });

  test("renders stereotype labels for special node kinds", () => {
    const code = `@startuml
artifact app
database db
app --> db
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text");
    assert.ok(
      texts.some((t) => typeof t.text === "string" && t.text.includes("«artifact»")),
      "should have artifact stereotype",
    );
    assert.ok(
      texts.some((t) => typeof t.text === "string" && t.text.includes("«database»")),
      "should have database stereotype",
    );
  });

  test("renders container as background rectangle", () => {
    const code = `@startuml
cloud vpc {
  artifact app
  artifact api
}
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.ok(rects.length >= 3, "container rect + 2 node rects");

    const texts = result.elements.filter((e) => e.type === "text");
    assert.ok(
      texts.some((t) => typeof t.text === "string" && t.text.includes("cloud")),
      "should render container kind label",
    );
  });

  test("relation labels are rendered", () => {
    const code = `@startuml
artifact app
database db
app --> db : JDBC
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    const labeled = arrows.find((a) => a.label && (a.label as any).text === "JDBC");
    assert.ok(labeled, "should have arrow with label");
  });

  test("dependency relation uses dashed style", () => {
    const code = `@startuml
artifact app
artifact config
app ..> config
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 1);
    assert.equal(arrows[0].strokeStyle, "dashed");
  });

  test("nodes have unique positions", () => {
    const code = `@startuml
artifact a
artifact b
artifact c
a --> b
b --> c
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 3);
    const positions = new Set(rects.map((r) => `${r.x},${r.y}`));
    assert.equal(positions.size, 3, "each node should have a unique position");
  });

  test("uses display label when available", () => {
    const code = `@startuml
artifact "Web Application" as webapp
storage data
webapp --> data
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);

    const texts = result.elements.filter((e) => e.type === "text");
    assert.ok(
      texts.some((t) => t.text === "Web Application"),
      "should display the label, not the alias",
    );
  });
});

// ── Sequence Diagram Converter Tests ────────────────────────────

describe("parsePlantUMLToExcalidraw - sequence diagrams", () => {
  test("converts basic sequence with participants and messages", () => {
    const code = `@startuml
Alice -> Bob: Request
Bob --> Alice: Response
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "sequence");
    assert.ok(result.elements.length > 0);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 4, "should have 4 participant boxes (2 top + 2 bottom)");

    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows.length, 2, "should have 2 message arrows");

    const lines = result.elements.filter((e) => e.type === "line");
    assert.equal(lines.length, 2, "should have 2 lifelines");
  });

  test("renders participant display names", () => {
    const code = `@startuml
participant "Auth Service" as Auth
participant "User DB" as DB
Auth -> DB: query
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    const texts = result.elements.filter((e) => e.type === "text");
    assert.ok(
      texts.some((t) => t.text === "Auth Service"),
      "should display the label",
    );
    assert.ok(
      texts.some((t) => t.text === "User DB"),
      "should display the label",
    );
  });

  test("lifelines are vertical dashed lines", () => {
    const code = `@startuml
Alice -> Bob: hello
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    const lines = result.elements.filter((e) => e.type === "line");
    assert.ok(lines.length >= 2, "should have lifelines");
    for (const line of lines) {
      assert.equal(line.strokeStyle, "dashed", "lifelines should be dashed");
    }
  });

  test("return messages use dashed arrows", () => {
    const code = `@startuml
Alice -> Bob: Request
Bob --> Alice: Response
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.equal(arrows[0].strokeStyle, "solid", "sync arrow should be solid");
    assert.equal(arrows[1].strokeStyle, "dashed", "return arrow should be dashed");
  });

  test("participants have unique X positions", () => {
    const code = `@startuml
Alice -> Bob: one
Bob -> Charlie: two
Charlie -> Dave: three
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    const rects = result.elements.filter((e) => e.type === "rectangle");
    // 4 participants x 2 (top + bottom) = 8 rects, but 4 unique X values
    const xPositions = new Set(rects.map((r) => r.x));
    assert.equal(xPositions.size, 4, "each participant should have unique X");
  });

  test("messages are ordered vertically", () => {
    const code = `@startuml
Alice -> Bob: first
Bob -> Charlie: second
Charlie -> Alice: third
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    const arrows = result.elements.filter((e) => e.type === "arrow");
    assert.ok(arrows[0].y < arrows[1].y, "first message above second");
    assert.ok(arrows[1].y < arrows[2].y, "second message above third");
  });

  test("handles many participant types", () => {
    const code = `@startuml
actor User
database DB
User -> DB: query
@enduml`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "sequence");
    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 4, "2 participants x 2 (top + bottom)");
  });
});

// ── Mindmap Diagram Converter ────────────────────────────────

describe("mindmap diagram converter", () => {
  test("converts basic mindmap to elements", () => {
    const code = `@startmindmap
* Root
** Child 1
** Child 2
@endmindmap`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "mindmap");
    assert.ok(result.elements.length > 0);

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 3, "root + 2 children");

    const texts = result.elements.filter((e) => e.type === "text");
    assert.equal(texts.length, 3, "text for each node");

    const lines = result.elements.filter((e) => e.type === "line");
    assert.equal(lines.length, 2, "branch line per child");
  });

  test("converts mindmap with left and right sides", () => {
    const code = `@startmindmap
* Center
** Right
-- Left
@endmindmap`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "mindmap");

    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 3);

    const lines = result.elements.filter((e) => e.type === "line");
    assert.equal(lines.length, 2);
  });

  test("returns empty elements for empty mindmap", () => {
    const code = `@startmindmap
@endmindmap`;
    const result = parsePlantUMLToExcalidraw(code);
    assert.equal(result.diagramType, "mindmap");
    assert.equal(result.elements.length, 0);
  });

  test("converts nested mindmap levels", () => {
    const code = `@startmindmap
* Root
** A
*** A1
** B
@endmindmap`;
    const result = parsePlantUMLToExcalidraw(code);
    const rects = result.elements.filter((e) => e.type === "rectangle");
    assert.equal(rects.length, 4, "root + A + A1 + B");

    const lines = result.elements.filter((e) => e.type === "line");
    assert.equal(lines.length, 3, "root->A, A->A1, root->B");
  });
});

describe("parsePlantUMLToExcalidraw - relations to a container", () => {
  type Box = { id: string; x: number; y: number; width: number; height: number };

  function draw(body: string, type: string) {
    const result = parsePlantUMLToExcalidraw(`@startuml\n${body}\n@enduml`);
    assert.equal(result.diagramType, type);
    const elements = result.elements as unknown as (Box & Record<string, any>)[];
    const rects = elements.filter((e) => e.type === "rectangle");
    const texts = elements.filter((e) => e.type === "text");
    /** The smallest box around a text. */
    const boxOf = (name: string) => {
      const found = texts.filter((t) => t.text === name || t.text.endsWith(`» ${name}`));
      assert.equal(found.length, 1, `${name} is written once`);
      return rects
        .filter((r) => holds(r, { ...found[0], width: 0, height: 0 }))
        .sort((a, b) => a.width * a.height - b.width * b.height)[0];
    };
    const arrows = elements.filter((e) => e.type === "arrow");
    return { rects, texts, arrows, boxOf };
  }
  const holds = (outer: Box, inner: Box) =>
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height;
  const areApart = (a: Box, b: Box) =>
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

  type Point = { x: number; y: number };
  const pathOf = (arrow: Record<string, any>): Point[] =>
    arrow.points.map(([x, y]: [number, number]) => ({ x: arrow.x + x, y: arrow.y + y }));
  /** Where the editor puts the label: at the middle point, or in the middle of the two. */
  const labelBox = (arrow: Record<string, any>): Box => {
    const path = pathOf(arrow);
    const half = path.length / 2;
    const [a, b] = [path[Math.ceil(half) - 1], path[Math.floor(half)]];
    const width = arrow.label.text.length * 10;
    return { id: "", x: (a.x + b.x) / 2 - width / 2, y: (a.y + b.y) / 2 - 12, width, height: 24 };
  };
  const samples = (path: Point[]) =>
    path.slice(1).flatMap((to, i) =>
      Array.from({ length: 50 }, (_, step) => ({
        x: path[i].x + ((to.x - path[i].x) * step) / 50,
        y: path[i].y + ((to.y - path[i].y) * step) / 50,
      })),
    );
  /** How much of the first path has the second one under it, from 0 to 1. */
  const shared = (a: Point[], b: Point[]) => {
    const others = samples(b);
    const all = samples(a);
    const isUnder = (p: Point) => others.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 4);
    return all.filter(isUnder).length / all.length;
  };

  for (const [name, type, body] of [
    [
      "two packages, one each way",
      "component",
      "package A {\n[a]\n}\npackage B {\n[b]\n}\nA --> B : asks for it\nB --> A : answers it",
    ],
    [
      "two packages, the same way",
      "component",
      "package A {\n[a]\n[c]\n}\npackage B {\n[b]\n}\nA --> B : asks for it\nA --> B : warns it",
    ],
    ["two components", "component", "[A] --> [B] : asks for it\n[B] --> [A] : answers it"],
    [
      "a node and something outside, three times",
      "deployment",
      "node A {\nartifact a\n}\ncloud B\nA --> B : one here\nB --> A : two here\nA --> B : three here",
    ],
    ["a component and itself", "component", "[A] --> [A] : asks for it\n[A] --> [A] : answers it"],
  ]) {
    test(`draws the relations of ${name} beside each other`, () => {
      const { arrows } = draw(body, type);

      arrows.forEach((one, i) => {
        for (const other of arrows.slice(i + 1)) {
          assert.ok(shared(pathOf(one), pathOf(other)) < 0.3, "the arrows are apart");
          assert.ok(areApart(labelBox(one), labelBox(other)), "the labels are apart");
        }
      });
    });
  }

  test("draws what only a relation in a node names inside of that node", () => {
    const { boxOf, rects } = draw(
      "node Server {\napp --> cache\nartifact log\nnode Rack {\ndisk --> app\n}\n}\nnode Client",
      "deployment",
    );

    assert.equal(rects.length, 7);
    for (const name of ["app", "cache", "Rack"]) assert.ok(holds(boxOf("Server"), boxOf(name)));
    assert.ok(holds(boxOf("Rack"), boxOf("disk")));
  });

  test("keeps an element where it is declared when a relation in another node names it", () => {
    const { boxOf, rects } = draw(
      "node A {\napp --> store\n}\nnode B {\ndatabase store\n}\ncloud web\nnode C {\nweb --> app\n}",
      "deployment",
    );

    assert.equal(rects.filter((r) => r.id === boxOf("store").id).length, 1);
    assert.ok(holds(boxOf("B"), boxOf("store")));
    assert.ok(holds(boxOf("A"), boxOf("app")));
    for (const name of ["A", "B", "C"]) assert.ok(areApart(boxOf(name), boxOf("web")));
  });

  test("keeps the name of an interface in a package away from what is around it", () => {
    const name = "The public interface of the billing service";
    const { texts, rects, boxOf } = draw(
      `package P {\n[A]\n() "${name}" as I\n[B]\n}\n[C]`,
      "component",
    );
    const text = texts.find((t) => t.text === name)!;
    const width = name.length * 8;
    const place = { id: "", x: text.x - width / 2, y: text.y, width, height: 18 };
    const outer = rects.reduce((a, b) => (a.width * a.height > b.width * b.height ? a : b));

    assert.ok(holds(outer, place), "the package has room for the name");
    for (const other of ["A", "B", "C"]) assert.ok(areApart(place, boxOf(other)));
  });

  test("draws a component and an interface with the same name, each with its relation", () => {
    const result = parsePlantUMLToExcalidraw(
      '@startuml\npackage P {\n[API]\n() "API"\n}\n[Web] --> [API]\n[Job] --> () "API"\n@enduml',
    );
    const elements = result.elements as Record<string, any>[];
    const circle = elements.find((e) => e.type === "ellipse")!;
    const [web, job] = elements.filter((e) => e.type === "arrow");
    const target = elements.find((e) => e.id === web.end.id)!;

    assert.equal(elements.filter((e) => e.text === "API").length, 2);
    assert.equal(target.type, "rectangle");
    assert.equal(job.end.id, circle.id);
  });

  test("gives the layout one edge for the relations of two packages, whatever they hold", () => {
    const names = Array.from({ length: 12 }, (_, i) => `P${i}`);
    const inside = (name: string) => Array.from({ length: 12 }, (_, i) => `${name}_${i}`);
    const relations = names.flatMap((left, i) =>
      names.slice(i + 1).map((right) => ({ left, right, label: null })),
    );
    const containers = arrangeContainers(
      names,
      {
        keyOf: (name) => name,
        nestedOf: () => [],
        childrenOf: (name) => inside(name).map((child) => ({ name: child, isRepeated: false })),
      },
      new Set(names.flatMap(inside)),
    );
    const bundles = bundleRelations([...relations, ...relations], containers);

    assert.equal(bundles.length, relations.length);
    assert.equal(bundles.filter(({ edge }) => edge).length, relations.length);
  });

  test("stops giving edges to the layout when a diagram has too many relations of packages", () => {
    const names = Array.from({ length: 40 }, (_, i) => `P${i}`);
    const packages = names.map((name) => `package ${name} {\n[${name}_in]\n}`);
    const relations = names.flatMap((left, i) =>
      names.slice(i + 1).map((r) => ({ left, right: r, label: null })),
    );
    const containers = arrangeContainers(
      names,
      {
        keyOf: (name) => name,
        nestedOf: () => [],
        childrenOf: (name) => [{ name: `${name}_in`, isRepeated: false }],
      },
      new Set(names.map((name) => `${name}_in`)),
    );
    const some = relations.slice(0, 250);
    const { arrows } = draw(
      [...packages, ...some.map(({ left, right }) => `${left} --> ${right}`)].join("\n"),
      "component",
    );

    assert.equal(bundleRelations(relations, containers).filter(({ edge }) => edge).length, 200);
    assert.equal(arrows.length, some.length);
  });

  for (const [name, type, body, from, to, boxes] of [
    [
      "a package",
      "component",
      "package Backend {\n[API]\n}\n[Web] --> Backend",
      "Web",
      "Backend",
      3,
    ],
    [
      "a package that comes later",
      "component",
      "[Web] --> Backend\npackage Backend {\n[API]\n}",
      "Web",
      "Backend",
      3,
    ],
    [
      "a package with an alias",
      "component",
      'package "Back end" as BE {\n[API]\n}\n[Web] --> BE',
      "Web",
      "Back end",
      3,
    ],
    [
      "a nested package",
      "component",
      "cloud AWS {\nnode EC2 {\n[API]\n}\n}\n[Web] --> EC2",
      "Web",
      "EC2",
      4,
    ],
    [
      "a package, from another one",
      "component",
      "package Front {\n[Web] --> Back\n}\npackage Back {\n[API]\n}\nFront --> Back",
      "Web",
      "Back",
      4,
    ],
    [
      "a node",
      "deployment",
      "node Server {\nartifact app\n}\nnode Client\nClient --> Server",
      "Client",
      "Server",
      3,
    ],
    [
      "a node that comes later, with an alias",
      "deployment",
      'node Client\nClient --> S\nnode "Main server" as S {\nartifact app\n}',
      "Client",
      "Main server",
      3,
    ],
    [
      "a nested node that comes later",
      "deployment",
      "node Client\nClient --> Inner\nnode Outer {\nnode Inner {\nartifact app\n}\n}",
      "Client",
      "Inner",
      4,
    ],
  ] as const) {
    test(`uses the box of ${name}`, () => {
      const { rects, arrows, boxOf } = draw(body, type);

      const [source, target] = [boxOf(from), boxOf(to)];
      assert.equal(rects.length, boxes);
      assert.deepEqual([arrows[0].start.id, arrows[0].end.id], [source.id, target.id]);
      assert.ok(areApart(source, target), "the arrow has room between the two");
      assert.ok(Math.hypot(arrows[0].width, arrows[0].height) >= 40);
    });
  }

  test("prefers a component with the name of its container", () => {
    const { arrows, rects } = draw("package API {\n[API]\n}\n[Web] --> [API]", "component");

    assert.equal(rects.length, 3);
    const target = rects.find((r) => r.id === arrows[0].end.id)!;
    assert.ok(rects.some((r) => r !== target && holds(r, target)));
  });

  test("goes from a container to what is inside it, and to itself", () => {
    const body = "node Server {\nartifact app\n}\nServer --> app\nServer --> Server";
    const { arrows, rects } = draw(body, "deployment");

    assert.equal(rects.length, 2);
    assert.ok(Math.hypot(arrows[0].width, arrows[0].height) >= 30);
    assert.ok(arrows[1].height > 0);
  });

  test("keeps what is outside of a container out of its box", () => {
    const body =
      "cloud AWS {\nnode EC2 {\n[API]\n[Jobs]\n}\n}\npackage Data {\n[DB]\n}\n" +
      "[Web] --> EC2\nEC2 --> Data\n[Web] --> [CDN]";
    const { boxOf } = draw(body, "component");

    for (const [outside, container] of [
      ["Web", "AWS"],
      ["CDN", "AWS"],
      ["Data", "AWS"],
      ["Web", "Data"],
    ]) {
      assert.ok(
        areApart(boxOf(outside), boxOf(container)),
        `${outside} is apart from ${container}`,
      );
    }
    for (const inside of ["API", "Jobs"]) assert.ok(holds(boxOf("EC2"), boxOf(inside)));
    assert.ok(holds(boxOf("AWS"), boxOf("EC2")));
  });

  test("puts a component in the package that declares it, not in the one that names it", () => {
    const body = "package P {\n[A] --> B\n}\npackage Q {\n[B]\n}";
    const { boxOf } = draw(body, "component");

    assert.ok(holds(boxOf("Q"), boxOf("B")));
    assert.ok(areApart(boxOf("P"), boxOf("B")));
  });

  test("draws a package whose components are all in another one too", () => {
    const body = "package X {\n[App]\n}\npackage Y {\n[App]\n}\n[Web] --> Y";
    const { rects, arrows, boxOf, texts } = draw(body, "component");

    assert.equal(rects.length, 4);
    assert.ok(texts.some((t) => t.text === "«package» Y"));
    assert.equal(arrows[0].end.id, boxOf("Y").id);
    assert.ok(holds(boxOf("X"), boxOf("App")) && areApart(boxOf("Y"), boxOf("App")));
  });

  for (const [name, body, inside, outside] of [
    [
      "an outer package, not in the nested one that names it",
      "package Outer {\n[A]\npackage Inner {\n[B] --> A\n}\n}",
      "Outer",
      "Inner",
    ],
    ["no package, when one only names it", "package P {\n[B] --> A\n}\n[A]", undefined, "P"],
    ["no package, also as an interface", "package P {\n[B] --> A\n}\ninterface A", undefined, "P"],
  ] as const) {
    test(`draws a component in ${name}`, () => {
      const { arrows, rects, boxOf } = draw(body, "component");
      const id = arrows[0].end.id;
      const target = parsedBox(body, id);

      assert.ok(areApart(boxOf(outside), target));
      if (inside) assert.ok(holds(boxOf(inside), target));
      assert.ok(rects.length >= 2);
    });
  }
  function parsedBox(body: string, id: string): Box {
    const counter = id.split("_").at(-1);
    const { elements } = parsePlantUMLToExcalidraw(`@startuml\n${body}\n@enduml`);
    return elements.find((e) => String(e.id).split("_").at(-1) === counter) as unknown as Box;
  }

  test("takes brackets for a component, although a package has the same name", () => {
    const { rects, arrows } = draw("package API {\n[Handler]\n}\n[Web] --> [API]", "component");

    assert.equal(rects.length, 4);
    const target = rects.find((r) => r.id === arrows[0].end.id)!;
    assert.ok(!rects.some((r) => r !== target && holds(target, r)));
  });

  test("draws the interfaces and follows the relations that are in a container", () => {
    const component = draw("package P {\ninterface I\n[A] --> I\n}", "component");
    const nodes = draw("node S {\nartifact a\nartifact b\na --> b\n}\nnode T", "deployment");

    assert.ok(component.arrows[0].end.id);
    assert.equal(nodes.arrows.length, 1);
    assert.deepEqual([nodes.rects.length, component.rects.length], [4, 2]);
  });

  test("accepts any name for a component in a package", () => {
    const names = ["container_0", "container_1", "constructor"];
    const body = `package P {\n${names.map((name) => `[${name}]`).join("\n")}\n}\n[Web] --> P`;
    const { boxOf } = draw(body, "component");

    for (const name of names) assert.ok(holds(boxOf("P"), boxOf(name)));
  });

  test("keeps both parts of a node that is declared twice", () => {
    const body = "node S {\nartifact a\n}\nnode S {\nartifact b\n}\na --> b";
    const { rects, boxOf } = draw(body, "deployment");

    assert.equal(rects.length, 3);
    for (const name of ["a", "b"]) assert.ok(holds(boxOf("S"), boxOf(name)));
  });

  test("goes around a package that is between two others", () => {
    const packages = ["P", "Q", "R"].map((name) => `package ${name} {\n[in ${name}]\n}`);
    const body = `${packages.join("\n")}\nP --> Q\nQ --> R\nP --> R : skip`;
    const { arrows, boxOf } = draw(body, "component");

    const [middle, skip] = [boxOf("Q"), arrows[2]];
    for (const [i, [x, y]] of skip.points.slice(1).entries()) {
      const [x0, y0] = skip.points[i];
      for (let t = 0; t <= 1; t += 0.02) {
        const at = { x: skip.x + x0 + (x - x0) * t, y: skip.y + y0 + (y - y0) * t };
        assert.ok(!holds(middle, { id: "", ...at, width: 0, height: 0 }));
      }
    }
    assert.deepEqual([skip.start.id, skip.end.id], [boxOf("P").id, boxOf("R").id]);
  });

  test("keeps the kind of a node that a relation names before its declaration", () => {
    const code =
      "@startuml\nnode Client\nClient --> Server\nnode Server {\nartifact app\n}\n" +
      "Server --> app\nServer --> db\ndatabase db\n@enduml";
    const texts = parsePlantUMLToExcalidraw(code).elements.map((e) => e.text);

    assert.ok(texts.includes("«artifact»") && texts.includes("«database»"));
  });

  test("draws a container that is empty when a relation needs it", () => {
    const { rects, arrows } = draw("package Empty {\n}\n[Web] --> Empty", "component");

    assert.equal(rects.length, 2);
    assert.ok(arrows[0].end.id);
  });
});

test("a message from a participant to itself is a loop with its label beside it", () => {
  const code = "@startuml\nAlice -> Alice: think about it for a while\nAlice -> Bob: hi\n@enduml";
  const elements = parsePlantUMLToExcalidraw(code).elements as unknown as Record<string, any>[];
  const [loop] = elements.filter((e) => e.type === "arrow");
  const label = elements.find((e) => e.type === "text" && e.text === "think about it for a while")!;
  const [own, next] = elements.filter((e) => e.type === "line");

  const xs = loop.points.map(([x]: [number]) => x);
  assert.ok(Math.max(...xs) >= 30 && loop.height >= 20);
  assert.equal(loop.x, own.x);
  assert.equal(loop.label, undefined);
  assert.ok(label.x > loop.x + Math.max(...xs));
  assert.ok(label.x + label.text.length * 8 < next.x, "the next line does not cross the label");
});
