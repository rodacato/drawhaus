import { measureLine } from "@drawhaus/helpers";

export const FONT_SIZE = 20;
/** Where the converter breaks a line, in pixels. */
export const MAX_LINE = 260;

/** The same sizes as the converter, so a new shape looks like the others. */
export function sizeFor(label: string, type: unknown): { width: number; height: number } {
  const lines = label.split("\n").flatMap(wrap);
  const width = Math.max(...lines.map((line) => measureLine(line, FONT_SIZE)));
  const height = lines.length * FONT_SIZE * 1.25;
  if (type === "diamond") return { width: (width + 14) * 2, height: (height + 12) * 2 };
  if (type === "ellipse") return { width: (width + 14) * 1.42, height: (height + 12) * 1.42 };
  return { width: Math.max(width, 20) + 36, height: height + 29 };
}

export function widthOf(text: string, fontSize: number): number {
  return Math.max(...text.split("\n").map((line) => measureLine(line, fontSize)));
}

function wrap(paragraph: string): string[] {
  const lines = [""];
  for (const word of paragraph.split(" ")) {
    const line = lines[lines.length - 1];
    const longer = line ? `${line} ${word}` : word;
    if (!line || measureLine(longer, FONT_SIZE) <= MAX_LINE) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}
