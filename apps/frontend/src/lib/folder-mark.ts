import type { Folder } from "@/api/folders";

export {
  automaticColor,
  automaticLetters,
  cleanLetters,
  contrast,
  FOLDER_COLORS,
  inkOn,
  MAX_LETTERS,
} from "@drawhaus/helpers";

export type Mark = Pick<Folder, "id" | "name" | "color" | "letters" | "icon">;

/** The path of each icon, on a grid of 24. Its key is what the server keeps. */
export const FOLDER_ICONS: Record<string, string> = {
  box: "M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  terminal: "M4 17l6-5-6-5M12 19h8",
  flag: "M5 22V3h13l-3 5 3 5H5",
  cloud: "M7 19a5 5 0 010-10 6 6 0 0111.5 2A4 4 0 0118 19z",
  star: "M12 2l3 6.5 7 .8-5.2 4.7 1.5 7-6.3-3.5L5.7 21l1.5-7L2 9.3l7-.8z",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 018 0v4",
  home: "M3 11l9-8 9 8v10H3zM9 21v-7h6v7",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  code: "M8 6l-6 6 6 6M16 6l6 6-6 6",
  database: "M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0",
  globe: "M12 2a10 10 0 100 20 10 10 0 000-20M2 12h20M12 2c5 5 5 15 0 20M12 2c-5 5-5 15 0 20",
  book: "M4 4h6a2 2 0 012 2v14a2 2 0 00-2-2H4zM20 4h-6a2 2 0 00-2 2v14a2 2 0 012-2h6z",
  heart: "M12 21C5 15 2 12 2 8a5 5 0 0110-1 5 5 0 0110 1c0 4-3 7-10 13z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  phone: "M7 2h10v20H7zM11 18h2",
  briefcase: "M3 7h18v13H3zM8 7V4h8v3M3 13h18",
};

/** For a folder whose name has no letters, such as a single emoji. */
export const PLAIN_FOLDER_ICON =
  "M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z";

/** The size of the letters, so that the widest ones also fit in a square of this side. */
export function letterSize(letters: string, side: number): number {
  const width = [...letters].reduce((sum, letter) => {
    const base = letter.normalize("NFD")[0];
    if (/[IJ1]/.test(base)) return sum + 0.45;
    // Other alphabets have letters as wide as the square of the font, such as 語 or Щ.
    return sum + (/[A-LN-VX-Z0-9]/.test(base) ? 0.72 : 1);
  }, 0);
  return Math.min(side * 0.42, (side * 0.8) / width);
}
