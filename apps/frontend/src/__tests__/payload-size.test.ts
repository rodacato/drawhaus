import { expect, test } from "vitest";
import { fitsRequest, fitsSocket, withLightDeletions } from "../lib/payload-size";

const MB = 1024 * 1024;

test("a payload fits up to the 5 MB of the server, whatever its characters take", () => {
  expect(fitsRequest({ text: "x".repeat(5 * MB - 100) })).toBe(true);
  expect(fitsRequest({ text: "x".repeat(5 * MB) })).toBe(false);
  expect(fitsRequest({ text: "ñ".repeat(3 * MB) })).toBe(false);
  expect(fitsSocket("save-scene", { text: "x".repeat(4.9 * MB) })).toBe(true);
  expect(fitsSocket("save-scene", { text: "x".repeat(5 * MB) })).toBe(false);
});

test("numbers with decimals take more in a socket message than in a request", () => {
  const points = new Array(700_000).fill(0.5);
  expect(fitsRequest({ points })).toBe(true);
  expect(fitsSocket("save-scene", { points })).toBe(false);
});

test("a deletion keeps what identifies it and loses its content; the rest stays as it is", () => {
  const content = {
    points: [
      [0, 0],
      [1, 1],
      [2, 2],
    ],
    pressures: [1, 2],
    customData: { a: 1 },
  };
  const line = { id: "l", version: 3, versionNonce: 7, type: "freedraw", ...content };
  const text = { id: "t", version: 1, type: "text", text: "Hi", originalText: "Hi" };
  const deleted = { isDeleted: true };

  expect(withLightDeletions([line, { ...line, ...deleted }, { ...text, ...deleted }])).toEqual([
    line,
    {
      ...{ id: "l", version: 3, versionNonce: 7, type: "freedraw", ...deleted },
      points: [
        [0, 0],
        [1, 1],
      ],
      pressures: [],
    },
    { ...text, ...deleted, text: "", originalText: "" },
  ]);
});
