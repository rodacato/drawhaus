import { describe, expect, test } from "vitest";
import { elementName, shorten } from "../lib/element-name";

const elements = [
  { id: "box", type: "rectangle" },
  { id: "t1", type: "text", containerId: "box", text: "API\nGateway", originalText: "API Gateway" },
  { id: "group", type: "rectangle" },
  { id: "group__title", type: "rectangle" },
  { id: "t3", type: "text", containerId: "group__title", text: "Server" },
  { id: "frame", type: "frame", name: "Checkout" },
  { id: "loose", type: "text", text: "Remember\nthis" },
  { id: "pen", type: "freedraw" },
  { id: "cleared", type: "ellipse" },
  { id: "t2", type: "text", containerId: "cleared", text: "Old", isDeleted: true },
  { id: "gone", type: "diamond", isDeleted: true },
];

describe("elementName", () => {
  test.each([
    ["box", "API Gateway"],
    ["group", "Server"],
    ["frame", "Checkout"],
    ["loose", "Remember this"],
    ["pen", "Drawing"],
    ["cleared", "Ellipse"],
    ["gone", null],
    ["never", null],
  ])("%s is %s", (id, name) => {
    expect(elementName(elements, id)).toBe(name);
  });
});

test("a long name is cut without breaking an emoji", () => {
  expect(shorten("API Gateway")).toBe("API Gateway");
  expect(shorten("ab🚀cd", 3)).toBe("ab🚀…");
});
