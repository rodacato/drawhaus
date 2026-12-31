/** Each one has enough contrast with one of the two inks. */
export const FOLDER_COLORS = [
  { name: "Red", hex: "#dc2626" },
  { name: "Orange", hex: "#f97316" },
  { name: "Amber", hex: "#f59e0b" },
  { name: "Yellow", hex: "#fde047" },
  { name: "Lime", hex: "#84cc16" },
  { name: "Emerald", hex: "#10b981" },
  { name: "Teal", hex: "#14b8a6" },
  { name: "Sky", hex: "#0ea5e9" },
  { name: "Blue", hex: "#1d4ed8" },
  { name: "Indigo", hex: "#4f46e5" },
  { name: "Violet", hex: "#7c3aed" },
  { name: "Pink", hex: "#db2777" },
  { name: "Wine", hex: "#9f1239" },
  { name: "Brown", hex: "#92400e" },
  { name: "Forest", hex: "#166534" },
  { name: "Slate", hex: "#64748b" },
] as const;

export const MAX_LETTERS = 3;
const DARK_INK = "#102633";

export function cleanLetters(text: string): string {
  const letters =
    text
      .normalize("NFC")
      .toUpperCase()
      .match(/[\p{L}\p{N}]/gu) ?? [];
  return letters.slice(0, MAX_LETTERS).join("");
}

/** The initials of the name, or the start of its only word. */
export function automaticLetters(name: string): string {
  const words = name.normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? [];
  return cleanLetters(words.length > 1 ? words.map((word) => [...word][0]).join("") : name);
}

/** From the id and not the name, so that the color stays when the folder gets another name. */
export function automaticColor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return FOLDER_COLORS[hash % FOLDER_COLORS.length].hex;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

export function inkOn(color: string): string {
  return contrast(color, "#ffffff") >= contrast(color, DARK_INK) ? "#ffffff" : DARK_INK;
}
