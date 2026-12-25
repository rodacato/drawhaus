import { detectType, load, parse } from "pele/lazy";
import type { ExcalidrawElementSkeleton } from "./types.js";

const NOTE = 2;
const SOLID_CROSS = 3;
const DOTTED_CROSS = 4;

interface SequenceMessage {
  from?: string;
  to?: string;
  type: number;
}

/**
 * Upstream draws a lost message (`-x`, `--x`) like a delivered one. Its arrows come in the
 * order of the messages, so the type of each message says which ones end in a bar.
 */
export async function withLostMessages(
  definition: string,
  elements: ExcalidrawElementSkeleton[],
): Promise<ExcalidrawElementSkeleton[]> {
  const messages = await readMessages(definition);
  const arrows = elements.filter((e) => e.type === "arrow");
  if (messages.length !== arrows.length) return elements;

  const lost = new Set(
    arrows.filter((_, i) => [SOLID_CROSS, DOTTED_CROSS].includes(messages[i].type)),
  );
  return elements.map((e) => (lost.has(e) ? { ...e, endArrowhead: "bar" } : e));
}

async function readMessages(definition: string): Promise<SequenceMessage[]> {
  try {
    if (detectType(definition) !== "sequence") return [];
    await load("sequence");
    const { messages } = parse(definition) as unknown as { messages: SequenceMessage[] };
    return messages.filter((m) => m.from && m.to && m.type !== NOTE);
  } catch {
    // Upstream repairs some definitions before parsing; those keep its arrowheads.
    return [];
  }
}
