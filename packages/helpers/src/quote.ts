// Line breaks that JSON leaves as they are, and marks that change the order of the text on screen.
const MISLEADING = /[\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;

/**
 * Text that somebody else wrote, as one quoted line of an answer for an agent. It cannot pass for
 * a line of the answer itself. With `limit`, the result is not longer than that, and says it is cut.
 */
export function quoteText(text: string, limit = Infinity): string {
  const quoted = escape(text);
  if (quoted.length <= limit) return quoted;

  const room = limit - `"" (cut)`.length;
  let used = 0;
  let kept = "";
  for (const char of text) {
    used += escape(char).length - 2;
    if (used > room) break;
    kept += char;
  }
  return `${escape(kept)} (cut)`;
}

function escape(text: string): string {
  return JSON.stringify(text).replace(MISLEADING, (char) => {
    return `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
}
