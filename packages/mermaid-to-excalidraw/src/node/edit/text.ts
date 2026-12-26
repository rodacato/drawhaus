import { expandLabels } from "@drawhaus/helpers";
import { DiagramCodeError } from "../convert.js";
import { isFrame, isLinear, isLooseText, isShape, quoteId, refsOf, type Board } from "./board.js";
import { boxOf, centerOf, num, pointsOf, type Box, type El } from "./geometry.js";
import { fits, growGroups } from "./placement.js";
import { placeIn, setBox } from "./resize.js";
import { sizeFor, widthOf } from "./size.js";

const LINE_HEIGHT = 1.25;
const TITLE_PADDING = 28;
const CAN_HOLD_TEXT = new Set(["rectangle", "stickynote", "diamond", "ellipse", "arrow"]);

/** Changes the text that a person, or `view`, reads as the one of this element. */
export function setText(board: Board, el: El, text: string): void {
  const id = String(el.id);
  if (el.type === "text") {
    const container = board.find(String(el.containerId));
    if (container && CAN_HOLD_TEXT.has(String(container.type)))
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
  const fontSize = num(board.textIn(String(title.id))?.fontSize) || 20;
  const width = Math.min(widthOf(text, fontSize) + TITLE_PADDING, box.width);
  const placed = board.update(String(title.id), { width, x: box.x + (box.width - width) / 2 });
  setBoundText(board, placed, text);
}

/** Keeps the style of the text that was there. The shape changes only when the text needs it. */
function setBoundText(board: Board, container: El, text: string, style: El = {}): void {
  const id = String(container.id);
  const old = board.textIn(id);
  const label = {
    ...style,
    ...(old && {
      fontSize: old.baseFontSize ?? old.fontSize,
      strokeColor: old.strokeColor,
      verticalAlign: old.verticalAlign,
      labelPosition: old.labelPosition,
    }),
    text,
  };
  const textId = old ? String(old.id) : board.labelIdFor(id);
  const refs = refsOf(container).filter((ref) => ref.type !== "text");
  const expand = (box: Box) => {
    const sized = isLinear(container)
      ? { ...container, x: num(container.x), y: num(container.y), points: pointsOf(container) }
      : { ...container, ...box };
    return expandLabels([{ ...sized, boundElements: refs, label }], () => textId) as [El, El];
  };

  const current = boxOf(container);
  let [holder, written] = expand(current);
  if (!isLinear(container)) {
    if (num(holder.height) > current.height) {
      const box = roomFor(board, container, text, boxOf(holder));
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
  };
  const aligned = !isLinear(container) && container.type !== "stickynote";
  board.update(textId, { ...kept, ...(aligned && placeIn(board.get(id), kept)) });
}

/** A box for a longer text: as wide as a new shape would be, or only taller. */
function roomFor(board: Board, el: El, text: string, taller: Box): Box {
  const current = boxOf(el);
  const size = sizeFor(text, el.type);
  const [width, height] = [
    Math.max(size.width, current.width),
    Math.max(size.height, current.height),
  ];
  const [cx, cy] = centerOf(current);
  const wider = { width, height, x: cx - width / 2, y: cy - height / 2 };
  const box = [wider, { ...wider, x: current.x, y: current.y }, taller].find((candidate) =>
    fits(board, el, candidate),
  );
  if (box) return box;
  throw new DiagramCodeError(
    `There is no room for that text in ${quoteId(el.id)}. Use a shorter one.`,
  );
}

function setLooseText(board: Board, el: El, text: string): void {
  const fontSize = num(el.fontSize) || 20;
  const width = widthOf(text, fontSize);
  const height = text.split("\n").length * fontSize * LINE_HEIGHT;
  const [cx, cy] = centerOf(boxOf(el));
  const x = el.textAlign === "center" ? cx - width / 2 : num(el.x);
  board.update(String(el.id), { text, originalText: text, width, height, x, y: cy - height / 2 });
}
