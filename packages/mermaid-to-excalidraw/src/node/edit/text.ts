import { expandLabels, fontSizeBeforeFit, SMALLER_FONT_SIZES } from "@drawhaus/helpers";
import { DiagramCodeError } from "../convert.js";
import {
  isFrame,
  isLinear,
  isLooseText,
  isShape,
  noRoom,
  quoteId,
  refsOf,
  type Board,
} from "./board.js";
import { boxOf, centerOf, num, pointsOf, type Box, type El } from "./geometry.js";
import { headerOf, setHeader } from "./header.js";
import { firstFit, growGroups } from "./placement.js";
import { innerRatio, PADDING, placeIn, setBox } from "./resize.js";
import { sizeFor, widthOf } from "./size.js";

const LINE_HEIGHT = 1.25;
const TITLE_PADDING = 28;
const CAN_HOLD_TEXT = new Set(["rectangle", "stickynote", "diamond", "ellipse", "arrow"]);

/** Changes the text that a person, or `view`, reads as the one of this element. */
export function setText(board: Board, el: El, text: string): void {
  const id = String(el.id);
  if (el.type === "text") {
    const container = board.find(String(el.containerId));
    const header = container && headerOf(board, container);
    if (header) setHeader(board, container, header, text);
    else if (container && CAN_HOLD_TEXT.has(String(container.type)))
      setBoundText(board, container, text);
    else setLooseText(board, el, text);
    return;
  }
  if (isFrame(el)) {
    board.update(id, { name: text });
    return;
  }
  const title = board.titleOf(id);
  if (title) {
    setTitle(board, el, title, text);
    return;
  }

  const header = headerOf(board, el);
  if (header) {
    setHeader(board, el, header, text);
    return;
  }

  const canHold = CAN_HOLD_TEXT.has(String(el.type));
  const bound = board.textIn(id);
  const loose = board.seen
    .looseTextsOf(id)
    .map((textId) => board.find(textId))
    .find((found) => found && isLooseText(found));
  const written = canHold ? loose : (bound ?? loose);
  if (written && !(canHold && bound)) {
    setLooseText(board, written, text);
    return;
  }
  if (!canHold) {
    throw new DiagramCodeError(
      `${quoteId(id)} is of the type ${quoteId(el.type)}, which has no text.`,
    );
  }
  const holdsShapes = isShape(el) && board.holdsShapes(el);
  setBoundText(board, el, text, holdsShapes ? { verticalAlign: "top" } : {});
}

function setTitle(board: Board, group: El, title: El, text: string): void {
  const box = boxOf(group);
  const bound = board.textIn(String(title.id));
  const fontSize = (bound && fontSizeBeforeFit(bound)) || num(bound?.fontSize) || 20;
  const width = Math.min(widthOf(text, fontSize) + TITLE_PADDING, box.width);
  const placed = board.update(String(title.id), { width, x: box.x + (box.width - width) / 2 });
  setBoundText(board, placed, text);
}

/** Where a shape can grow for its text, and what to call it when there is no place. */
interface Room {
  owner: unknown;
  find(taller: Box, fontSize: number): Box | undefined;
}

/**
 * Keeps the style of the text that was there. The shape changes only when the text needs it, and
 * the letters get smaller only when there is no room for a larger shape.
 */
export function setBoundText(
  board: Board,
  container: El,
  text: string,
  style: El = {},
  room: Room = {
    owner: container.id,
    find: (taller, fontSize) => roomFor(board, container, text, taller, fontSize),
  },
): void {
  const id = String(container.id);
  const old = board.textIn(id);
  const label: El = {
    ...style,
    ...(old && {
      fontSize: old.baseFontSize ?? fontSizeBeforeFit(old) ?? old.fontSize,
      strokeColor: old.strokeColor,
      verticalAlign: old.verticalAlign,
      labelPosition: old.labelPosition,
    }),
    text,
  };
  const textId = old ? String(old.id) : board.labelIdFor(id);
  const refs = refsOf(container).filter((ref) => ref.type !== "text");
  const expand = (box: Box, fontSize: unknown = label.fontSize) => {
    const sized = isLinear(container)
      ? { ...container, x: num(container.x), y: num(container.y), points: pointsOf(container) }
      : { ...container, ...box };
    return expandLabels(
      [{ ...sized, boundElements: refs, label: { ...label, fontSize } }],
      () => textId,
    ) as [El, El];
  };

  const current = boxOf(container);
  let [holder, written] = expand(current);
  if (!isLinear(container)) {
    const wanted = fontSizeBeforeFit(written);
    let box: Box | undefined;
    const larger = wanted ? [wanted, ...SMALLER_FONT_SIZES.filter((size) => size < wanted)] : [];
    for (const size of larger.filter((size) => size > num(written.fontSize))) {
      const taller = heightFor((at) => expand(at, size), current, container.type);
      const found = room.find(taller, size);
      // With a word that is too long the letters get smaller anyway, so this box is not for them.
      if (found && num(expand(found, size)[1].fontSize) === size) {
        box = found;
        break;
      }
    }
    if (!box && num(holder.height) > current.height) {
      box = room.find(boxOf(holder), num(written.fontSize));
      if (!box) throw noRoom(room.owner);
    }
    if (box) {
      [holder, written] = expand(box);
      const groups = board.around(container);
      setBox(board, id, boxOf(holder));
      growGroups(board, groups, boxOf(holder));
    } else if (num(container.width) < 0 || num(container.height) < 0) {
      board.update(id, { ...current });
    }
  }
  board.update(id, { boundElements: holder.boundElements ?? refs });
  if (!old) {
    board.add(written);
    return;
  }
  const kept = {
    ...written,
    fontFamily: old.fontFamily ?? written.fontFamily,
    textAlign: old.textAlign ?? written.textAlign,
    verticalAlign: old.verticalAlign ?? written.verticalAlign,
    opacity: old.opacity ?? written.opacity,
    ...(Boolean(old.customData ?? written.customData) && {
      customData: { ...(old.customData as El), shrunk: undefined, ...(written.customData as El) },
    }),
  };
  const aligned = !isLinear(container) && container.type !== "stickynote";
  board.update(textId, { ...kept, ...(aligned && placeIn(board.get(id), kept)) });
}

/** The box that holds the text at its own size and is not wider, unless a word is too long for it. */
function heightFor(expand: (box: Box) => [El, El], current: Box, type: unknown): Box {
  const [, text] = expand({ ...current, height: Number.MAX_SAFE_INTEGER });
  if (fontSizeBeforeFit(text)) return current;
  const height = Math.ceil((num(text.height) + PADDING * 2) / innerRatio(type));
  return { ...current, height: Math.max(height, current.height) };
}

/** A box for a longer text: as wide as a new shape would be, or only taller. */
function roomFor(
  board: Board,
  el: El,
  text: string,
  taller: Box,
  fontSize: number,
): Box | undefined {
  const current = boxOf(el);
  const size = sizeFor(text, el.type, fontSize);
  const [width, height] = [
    Math.max(size.width, current.width),
    Math.max(size.height, current.height),
  ];
  const [cx, cy] = centerOf(current);
  const wider = { width, height, x: cx - width / 2, y: cy - height / 2 };
  const options = [wider, { ...wider, x: current.x, y: current.y }, taller];
  return firstFit(
    board,
    el,
    options.map((box) => ({ box })),
  )?.box;
}

function setLooseText(board: Board, el: El, text: string): void {
  const fontSize = num(el.fontSize) || 20;
  const width = widthOf(text, fontSize);
  const height = text.split("\n").length * fontSize * LINE_HEIGHT;
  const [cx, cy] = centerOf(boxOf(el));
  const x = el.textAlign === "center" ? cx - width / 2 : num(el.x);
  board.update(String(el.id), { text, originalText: text, width, height, x, y: cy - height / 2 });
}
