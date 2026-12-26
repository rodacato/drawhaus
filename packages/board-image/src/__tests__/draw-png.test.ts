import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { BoardImageError, drawPng, PainterBusyError } from "../../dist/index.js";

const box = (id: string, x: number, more = {}) => ({
  id,
  type: "rectangle",
  x,
  y: 0,
  width: 200,
  height: 100,
  strokeColor: "#1e1e1e",
  backgroundColor: "#ff0000",
  fillStyle: "solid",
  ...more,
});
const text = (value: string, more = {}) => ({
  id: "t",
  type: "text",
  x: 0,
  y: 0,
  width: 200,
  height: 50,
  text: value,
  originalText: value,
  fontSize: 40,
  fontFamily: 5,
  ...more,
});

async function pixels(png: Buffer) {
  const image = await loadImage(png);
  const context = createCanvas(image.width, image.height).getContext("2d");
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  return { width: image.width, height: image.height, data };
}

const at = (image: { width: number; data: Uint8ClampedArray }, x: number, y: number) => [
  ...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3),
];

const isDark = (image: { data: Uint8ClampedArray }) => {
  let dark = 0;
  for (let i = 0; i < image.data.length; i += 4) if (image.data[i] < 100) dark++;
  return dark;
};

describe("drawPng", () => {
  it("draws the shapes in their place, on white", async () => {
    const image = await pixels(await drawPng([box("a", 0), box("b", 600)], { maxSize: 400 }));

    assert.equal(image.width, 400);
    const middle = Math.round(image.height / 2);
    assert.deepEqual(at(image, 50, middle), [255, 0, 0]);
    assert.deepEqual(at(image, 200, middle), [255, 255, 255]);
    assert.deepEqual(at(image, 350, middle), [255, 0, 0]);
  });

  it("draws text with the fonts of the editor", async () => {
    const wide = isDark(await pixels(await drawPng([text("MMMMMM")], { maxSize: 400 })));
    const thin = isDark(await pixels(await drawPng([text("......")], { maxSize: 400 })));
    const other = await drawPng([text("MMMMMM", { fontFamily: 3 })], { maxSize: 400 });
    const chinese = isDark(await pixels(await drawPng([text("白板")], { maxSize: 400 })));

    assert.ok(wide > thin * 3, `${wide} ${thin}`);
    assert.ok(chinese > 100, `${chinese}`);
    assert.notDeepEqual(other, await drawPng([text("MMMMMM")], { maxSize: 400 }));
  });

  it("does not draw what was deleted, and refuses an empty board", async () => {
    const deleted = box("a", 0, { isDeleted: true });

    await assert.rejects(drawPng([deleted], { maxSize: 300 }), /empty/);
    const image = await pixels(await drawPng([deleted, box("b", 5000)], { maxSize: 300 }));
    assert.ok(image.width / image.height < 3);
  });

  it("outlives a board that uses up the memory", async () => {
    const huge = box("a", 0, { width: 9e6, height: 9e6, fillStyle: "hachure" });

    await assert.rejects(drawPng([huge], { maxSize: 300 }), BoardImageError);
    assert.ok((await drawPng([box("b", 0)], { maxSize: 300 })).length > 100);
  });

  it("stops a board that fills the memory outside of the heap", async () => {
    const points = Array.from({ length: 49_000 }, (_, i) => [i / 10, (i * 7) % 50]);
    const stroke = { id: "p", type: "freedraw", x: 0, y: 0, width: 4900, height: 50, points };

    await assert.rejects(drawPng([stroke], { maxSize: 1568 }), BoardImageError);
    assert.ok((await drawPng([box("b", 0)], { maxSize: 300 })).length > 100);
  });

  it("stops a board that takes too long, and what is too large does not start", async () => {
    const many = Array.from({ length: 3000 }, (_, i) => box(`b${i}`, i * 300));
    const points = Array.from({ length: 50_001 }, (_, i) => [i, 0]);

    await assert.rejects(drawPng(many, { maxSize: 300, timeoutMs: 20 }), BoardImageError);
    await assert.rejects(drawPng([...many, ...many], { maxSize: 300 }), /too large/);
    await assert.rejects(drawPng([box("p", 0, { points })], { maxSize: 300 }), /too large/);
    await assert.rejects(drawPng([text("abc ".repeat(60_000))], { maxSize: 300 }), /too large/);
    const customData = { long: "x".repeat(5_000_000) };
    await assert.rejects(drawPng([box("c", 0, { customData })], { maxSize: 300 }), /too large/);
  });

  it("does not count the start of the painter as time of the board", async () => {
    const many = Array.from({ length: 3000 }, (_, i) => box(`b${i}`, i * 300));
    await assert.rejects(drawPng(many, { maxSize: 300, timeoutMs: 5 }), BoardImageError);

    assert.ok((await drawPng([box("a", 0)], { maxSize: 300, timeoutMs: 200 })).length > 100);
  });

  it("has a limit of images that wait", async () => {
    const all = Array.from({ length: 30 }, () => drawPng([box("a", 0)], { maxSize: 100 }));
    const results = await Promise.allSettled(all);

    const refused = results.filter((result) => result.status === "rejected");
    assert.equal(refused.length, 10);
    assert.ok(refused.every(({ reason }) => reason instanceof PainterBusyError));
  });
});
