import { fontSizeBeforeFit, partOf, SMALLER_FONT_SIZES } from "@drawhaus/helpers";
import { DiagramCodeError } from "../convert.js";
import { drawWithPart, readPart, sizeWithPart, type Look, type Part } from "../part.js";
import { isLooseText, isShape, noRoom, quoteId, refsOf, type Board } from "./board.js";
import { boxOf, centerOf, holds, num, type Box, type El } from "./geometry.js";
import { headerOf } from "./header.js";
import { firstFit, growGroups } from "./placement.js";
import { setBox } from "./resize.js";
import { FONT_SIZE, MAX_LINE } from "./size.js";

/** The least space that a text keeps at both sides of its box, together. */
const TIGHT = 10;

/**
 * The detail or the code of a box, which is a text that is not bound to it. A person can make it
 * longer than the box, or put other shapes in the box, so what it is counts before where it is.
 */
export function partIn(board: Board, shape: El): El | undefined {
  if (shape.type !== "rectangle") return undefined;
  const parts = board.all().filter((el) => partOf(el) !== undefined);
  if (parts.length === 0) return undefined;

  const names = [`${shape.id}:detail`, `${shape.id}:code`];
  const named = parts.find(({ id }) => {
    return names.some((name) => id === name || String(id).startsWith(`${name}~`));
  });
  if (named) return named;

  // A copy has ids of its own, but it keeps the group.
  const [group] = groupsOf(shape);
  const members = group ? board.all().filter((el) => groupsOf(el).includes(group)) : [];
  if (members.filter(isShape).length === 1) {
    const grouped = members.find((el) => partOf(el) !== undefined);
    if (grouped) return grouped;
  }
  if (board.holdsShapes(shape)) return undefined;
  return board.inside(shape).find((el) => partOf(el) !== undefined);
}

/** The box that a text belongs to, when that box has a detail or a code. */
export function boxWithPart(board: Board, el: El): El | undefined {
  if (el.type !== "text") return el.type === "rectangle" && partIn(board, el) ? el : undefined;
  if (partOf(el)) {
    return board.all().find((shape) => {
      board.checkTime();
      return partIn(board, shape)?.id === el.id;
    });
  }
  const container = board.find(String(el.containerId));
  return container && partIn(board, container) ? container : undefined;
}

/** Writes the label, the detail or the code of a box, and makes it larger when they need it. */
export function setContent(board: Board, shape: El, label: string | undefined, part?: Part): void {
  const id = String(shape.id);
  const old = partIn(board, shape);
  const isBox = shape.type === "rectangle" && !board.holdsShapes(shape);
  if (!isBox || (!old && headerOf(board, shape))) {
    throw new DiagramCodeError(`${quoteId(id)} cannot hold a detail or a code. Only a box can.`);
  }
  const bound = board.textIn(id);
  const title = bound ?? looseNameOf(board, shape);
  const text = label ?? (title && String(title.originalText ?? title.text));
  if (!text) {
    throw new DiagramCodeError(`${quoteId(id)} has no text of its own. Send its label too.`);
  }
  const content = part ?? (old && readPart(old));
  if (!content) return;

  // A detail that becomes a code, or the other way around, starts with the look of what it is now.
  const sameKind = old && partOf(old) === content.kind;
  const labelSize = (title && (fontSizeBeforeFit(title) ?? num(title.fontSize))) || FONT_SIZE;
  const wanted = { labelSize, ...(sameKind && { partSize: num(old.fontSize) || undefined }) };
  const { box, look } = roomFor(board, shape, text, content, wanted);

  const groups = board.around(shape);
  setBox(board, id, box);
  growGroups(board, groups, box);
  if (title && !bound) board.remove(new Set([String(title.id)]));

  const refs = refsOf(shape).filter((ref) => ref.type !== "text");
  const drawn = drawWithPart(
    { ...board.get(id), boundElements: refs },
    { text },
    content,
    {
      label: bound ? String(bound.id) : board.labelIdFor(id),
      part: old ? String(old.id) : board.freeId(`${id}:${content.kind}`),
    },
    look,
  );
  board.update(id, { groupIds: drawn.box.groupIds, boundElements: drawn.box.boundElements });

  const shrunk = look.labelSize !== labelSize && { from: labelSize, to: look.labelSize };
  const written = {
    ...drawn.title,
    ...styleOf(title, ["fontFamily", "textAlign", "strokeColor", "opacity"]),
    customData: { ...(title?.customData as El), shrunk: shrunk || undefined },
  };
  const under = {
    ...drawn.under,
    ...styleOf(old, sameKind ? ["fontFamily", "textAlign", "strokeColor", "opacity"] : ["opacity"]),
  };
  for (const el of [written, under] as El[]) {
    if (board.has(String(el.id))) board.update(String(el.id), el);
    else board.add(el);
  }
}

/** A box where both texts fit: wider, then only taller, and with smaller letters at the end. */
function roomFor(
  board: Board,
  shape: El,
  text: string,
  part: Part,
  wanted: Look & { labelSize: number },
): { box: Box; look: Look } {
  const current = boxOf(shape);
  const [cx, cy] = centerOf(current);
  const narrow = { maxLine: Math.min(current.width - TIGHT, MAX_LINE), sides: TIGHT };
  const looks: Look[] = [
    wanted,
    { ...wanted, ...narrow },
    ...SMALLER_FONT_SIZES.filter((size) => size < wanted.labelSize).map((labelSize) => {
      return { ...wanted, ...narrow, labelSize };
    }),
  ];
  for (const look of looks) {
    const needed = sizeWithPart(text, part, look);
    if (needed.width <= current.width && needed.height <= current.height) {
      return { box: current, look };
    }
    const width = Math.max(needed.width, current.width);
    const height = Math.max(needed.height, current.height);
    const found = firstFit(board, shape, [
      { box: { width, height, x: cx - width / 2, y: cy - height / 2 } },
      { box: { width, height, x: current.x, y: current.y } },
      { box: { width, height, x: current.x, y: current.y + current.height - height } },
    ]);
    if (found) return { box: found.box, look };
  }
  throw noRoom(shape.id);
}

/** A person can write the name of a box as a text over it, and `view` reads it as its label. */
function looseNameOf(board: Board, shape: El): El | undefined {
  const names = board.seen
    .looseTextsOf(String(shape.id))
    .map((id) => board.find(id))
    .filter((el): el is El => {
      return Boolean(el && isLooseText(el) && !partOf(el) && holds(boxOf(shape), boxOf(el)));
    });
  if (names.length <= 1) return names[0];
  throw new DiagramCodeError(
    `${quoteId(shape.id)} has more than one text in it, so it cannot hold a detail or a code.`,
  );
}

function styleOf(el: El | undefined, keys: string[]): El {
  return Object.fromEntries(keys.flatMap((key) => (el?.[key] == null ? [] : [[key, el[key]]])));
}

function groupsOf(el: El): unknown[] {
  return Array.isArray(el.groupIds) ? el.groupIds : [];
}
