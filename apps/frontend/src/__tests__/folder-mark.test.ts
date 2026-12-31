import { describe, test, expect } from "vitest";
import {
  automaticColor,
  automaticLetters,
  cleanLetters,
  contrast,
  FOLDER_COLORS,
  FOLDER_ICONS,
  inkOn,
  letterSize,
} from "@/lib/folder-mark";

describe("the letters of a folder", () => {
  test.each([
    ["Stockerly", "STO"],
    ["Control Rod", "CR"],
    ["one-card-dungeon", "OCD"],
    ["a b c d", "ABC"],
    ["🎡 Mi Feria", "MF"],
    ["ñandú", "ÑAN"],
    ["n\u0303u", "ÑU"],
    ["Go", "GO"],
    ["🎡", ""],
  ])("of %s are %s", (name, letters) => {
    expect(automaticLetters(name)).toBe(letters);
  });

  test("that a person writes keep only three letters or numbers", () => {
    expect(cleanLetters("a-1 🎡bcd")).toBe("A1B");
  });
});

describe("the size of the letters", () => {
  test.each(["日本語", "你好吗", "한국어", "ШЩЖ", "WMW"])(
    "lets %s fit in the square",
    (letters) => {
      // Each of these letters takes about the whole size of the font.
      expect(letterSize(letters, 28) * 3).toBeLessThan(28);
    },
  );

  test("is larger for narrow letters, with or without an accent", () => {
    expect(letterSize("STO", 28)).toBeGreaterThan(letterSize("日本語", 28));
    expect(letterSize("ÑÁÉ", 28)).toBe(letterSize("NAE", 28));
  });
});

describe("the color of a folder", () => {
  test("can be read under its letters, whichever it is", () => {
    for (const { name, hex } of FOLDER_COLORS) {
      expect(contrast(hex, inkOn(hex)), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("is one of the palette, the same each time, and not the same for all", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `3f2a-${i}-b1`);
    const colors = ids.map(automaticColor);
    expect(ids.map(automaticColor)).toEqual(colors);
    expect(new Set(colors).size).toBeGreaterThan(8);
    for (const color of colors) expect(FOLDER_COLORS.map((c) => c.hex)).toContain(color);
  });
});

test("the server takes the name of every icon", () => {
  for (const name of Object.keys(FOLDER_ICONS)) expect(name).toMatch(/^[a-z-]{1,30}$/);
});
