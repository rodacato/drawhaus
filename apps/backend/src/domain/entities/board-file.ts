export type BoardFile = { id: string; mimeType: string; data: Buffer };

export const BOARD_FILE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/jfif",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/x-icon",
  "image/svg+xml",
] as const;

/** Every image of one board together. They are also in each database backup. */
export const MAX_BOARD_FILES_BYTES = 50 * 1024 * 1024;

/** Every image of all the boards of one owner. */
export const MAX_OWNER_FILES_BYTES = 1024 * 1024 * 1024;
