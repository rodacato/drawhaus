import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { quoteText } from "../quote.js";

describe("quoteText", () => {
  it("keeps the text on one line, whatever breaks it", () => {
    const text = 'a"\n- b\u2028- c\u0085- d\u202ee';
    const quoted = quoteText(text);

    assert.doesNotMatch(quoted, /[\n\u0085\u2028\u202e]/);
    assert.equal(JSON.parse(quoted), text);
  });

  it("counts the escaped text for its limit, and says that it is cut", () => {
    for (const text of ["x".repeat(500), "\u0001".repeat(500), "🙂".repeat(500)]) {
      const quoted = quoteText(text, 100);

      assert.ok(quoted.length <= 100 && quoted.length > 80, `${quoted.length}`);
      assert.match(quoted, /^".*" \(cut\)$/u);
      assert.ok(text.startsWith(JSON.parse(quoted.replace(/ \(cut\)$/, ""))));
    }
    assert.equal(quoteText("short", 100), '"short"');
  });
});
