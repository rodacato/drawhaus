import { DiagramCodeError } from "../convert.js";
import { drawWithPart, readPart, sizeWithPart, type Part } from "../part.js";
import { noRoom, quoteId, refsOf, type Board } from "./board.js";
import { boxOf, centerOf, type El } from "./geometry.js";
import { headerOf } from "./header.js";
import { firstFit, growGroups } from "./placement.js";
import { setBox } from "./resize.js";

/** The detail or the code of a box, which is a text in it that is not bound to it. */
export function partIn(board: Board, shape: El): El | undefined {
  if (shape.type !== "rectangle" || board.holdsShapes(shape)) return undefined;
  return board.inside(shape).find((el) => readPart(el) !== undefined);
}

/** Writes the label, the detail or the code of a box, and makes it larger when they need it. */
export function setContent(board: Board, shape: El, label: string | undefined, part?: Part): void {
  const id = String(shape.id);
  if (shape.type !== "rectangle" || board.holdsShapes(shape) || headerOf(board, shape)) {
    throw new DiagramCodeError(`${quoteId(id)} cannot hold a detail or a code. Only a box can.`);
  }
  const title = board.textIn(id);
  const text = label ?? (title && String(title.originalText ?? title.text));
  if (!text) {
    throw new DiagramCodeError(`${quoteId(id)} has no text of its own. Send its label too.`);
  }
  const old = partIn(board, shape);
  const content = part ?? (old && readPart(old));
  if (!content) return;

  const current = boxOf(shape);
  const needed = sizeWithPart(text, content);
  let box = current;
  if (needed.width > current.width || needed.height > current.height) {
    const width = Math.max(needed.width, current.width);
    const height = Math.max(needed.height, current.height);
    const [cx, cy] = centerOf(current);
    const found = firstFit(board, shape, [
      { box: { width, height, x: cx - width / 2, y: cy - height / 2 } },
      { box: { width, height, x: current.x, y: current.y } },
    ]);
    if (!found) throw noRoom(id);
    box = found.box;
  }

  const groups = board.around(shape);
  setBox(board, id, box);
  growGroups(board, groups, box);

  const refs = refsOf(shape).filter((ref) => ref.type !== "text");
  const partId = old ? String(old.id) : board.freeId(`${id}:${content.kind}`);
  const drawn = drawWithPart(
    { ...board.get(id), boundElements: refs },
    { text, strokeColor: title?.strokeColor },
    content,
    title ? String(title.id) : board.labelIdFor(id),
    partId,
  );
  board.update(id, { groupIds: drawn.box.groupIds, boundElements: drawn.box.boundElements });
  for (const el of [drawn.title, drawn.under]) {
    if (board.has(String(el.id))) board.update(String(el.id), el);
    else board.add(el);
  }
}
