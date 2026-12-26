export type PaintRequest = { board: string; maxSize: number };
export type PaintReply = { png: Uint8Array } | { error: string };
/** What the painter sends once, when it can take work. */
export const READY = "ready";
