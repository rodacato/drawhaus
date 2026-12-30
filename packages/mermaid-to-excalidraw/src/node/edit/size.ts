import { measureLine } from "@drawhaus/helpers";

export const FONT_SIZE = 20;
/** Where the converter breaks a line, in pixels. */
export const MAX_LINE = 260;

/** The same sizes as the converter, so a new shape looks like the others. */
export function sizeFor(
  label: string,
  type: unknown,
  fontSize = FONT_SIZE,
): { width: number; height: number } {
  const lines = label.split("\n").flatMap((line) => wrap(line, MAX_LINE, fontSize));
  const width = Math.max(...lines.map((line) => measureLine(line, fontSize)));
  const height = lines.length * fontSize * 1.25;
  if (type === "diamond") return { width: (width + 14) * 2, height: (height + 12) * 2 };
  if (type === "ellipse") return { width: (width + 14) * 1.42, height: (height + 12) * 1.42 };
  // A note has a wider padding, and its date at the bottom.
  const around = type === "stickynote" ? 52 : 29;
  return { width: Math.max(width, 20) + 36, height: height + around };
}

export function widthOf(text: string, fontSize: number): number {
  return Math.max(...text.split("\n").map((line) => measureLine(line, fontSize)));
}

export function wrap(paragraph: string, maxWidth: number, fontSize: number): string[] {
  const lines = [""];
  for (const word of paragraph.split(" ")) {
    const line = lines[lines.length - 1];
    const longer = line ? `${line} ${word}` : word;
    if (!line || measureLine(longer, fontSize) <= maxWidth) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}
