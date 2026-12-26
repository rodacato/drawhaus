import { quoteText } from "@drawhaus/helpers";
import type { OpenComments } from "../../../application/use-cases/comments/list-open-comments";
import type { CommentReply, CommentThread } from "../../../domain/entities/comment";

// The id that the app gives to a comment about no element in particular.
const WHOLE_BOARD = "__general__";
const MAX_LENGTH = 40_000;

/** Every thread gets the same room, so a long one cannot hide the others. */
export function describeOpenComments(
  { threads, older, editors }: OpenComments,
  nameOf: (elementId: string) => string,
): string {
  if (threads.length === 0) return "";

  const room = Math.floor(MAX_LENGTH / threads.length);
  const signed = ({
    authorId,
    authorName,
    agentName,
  }: Pick<CommentReply, "authorId" | "authorName" | "agentName">) => {
    const agent = agentName ? `agent ${quoteText(agentName)} of ` : "";
    return `${agent}${quoteText(authorName)}${editors.has(authorId) ? "" : " (cannot edit)"}`;
  };
  const write = (thread: CommentThread): string => {
    const about = thread.elementId === WHOLE_BOARD ? "the whole board" : nameOf(thread.elementId);
    const forBody = thread.replies.length > 0 ? Math.floor(room / 2) : room;
    const body = quoteText(thread.body, forBody);
    let left = room - body.length;

    const replies: string[] = [];
    for (const reply of [...thread.replies].reverse()) {
      // The last one is always there, even if it has to be cut.
      if (replies.length > 0 && quoteText(reply.body).length > left) break;
      const text = quoteText(reply.body, left);
      left -= text.length;
      replies.unshift(`  - ${signed(reply)}: ${text}`);
    }
    const hidden = thread.replies.length - replies.length;
    return [
      `- thread ${thread.id}, about ${about}`,
      `  - ${signed({ ...thread, agentName: null })}: ${body}`,
      ...(hidden > 0 ? [`  - (${hidden} older replies are not shown)`] : []),
      ...replies,
    ].join("\n");
  };

  const more = older > 0 ? [`(${older} older threads are not shown)`] : [];
  return ["Open comments:", ...threads.map(write), ...more].join("\n");
}
