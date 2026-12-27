import { endsOf, isLinear, isLooseText, noRoom, type Board } from "./board.js";
import { boxOf, centerOf, num, pointsOf, type Box, type El, type Point } from "./geometry.js";
import { firstFit, growGroups } from "./placement.js";
import { pathOf, setBox } from "./resize.js";
import { MAX_LINE, widthOf, wrap } from "./size.js";

/** The name of a class or an entity, over the line that divides it from its rows. */
export interface Header {
  title: El;
  dividers: El[];
  /** The rows, and what else is in the box: the kind of a class over its name, for example. */
  rest: El[];
}

const LINE_HEIGHT = 1.25;
const TITLE_PADDING = 28;
const TITLE_GAP = 8;
const MAX_TITLE = 480;
const SLACK = 8;
const ANNOTATION = /^[«<].*[»>]$/;

export function headerOf(board: Board, el: El): Header | undefined {
  if (el.type !== "rectangle" || board.holdsShapes(el)) return undefined;
  const { width } = boxOf(el);
  const inside = board.inside(el);
  const dividers = inside
    .filter((part) => isDivider(part) && boxOf(part).width >= width - SLACK)
    .sort((a, b) => num(a.y) - num(b.y));
  if (dividers.length === 0) return undefined;

  const bound = board.textIn(String(el.id));
  const isTitle = (part: El) =>
    isLooseText(part) &&
    !ANNOTATION.test(String(part.text).trim()) &&
    centerOf(boxOf(part))[1] < num(dividers[0].y);
  const title = bound
    ? bound.verticalAlign === "top" && bound
    : inside
        .filter(isTitle)
        .sort((a, b) => num(a.y) - num(b.y))
        .at(-1);
  if (!title) return undefined;
  const rest = inside.filter((part) => {
    return part !== title && !dividers.includes(part) && !endsOf(part).some(Boolean);
  });
  return { title, dividers, rest };
}

/** Makes the box wider for a longer name, and moves the rows down when it takes more lines. */
export function setHeader(board: Board, el: El, header: Header, text: string): void {
  const { title, dividers, rest } = header;
  const id = String(el.id);
  const before = boxOf(el);
  const fontSize = num(title.baseFontSize) || num(title.fontSize) || 20;
  const top = num(title.y);
  const divider = num(dividers[0].y);

  const sizeWith = (lines: string[]) => {
    const height = lines.length * fontSize * LINE_HEIGHT;
    const width = widthOf(lines.join("\n"), fontSize);
    const push = Math.max(0, top + height + TITLE_GAP - divider);
    return { lines, width, height, push, box: Math.max(before.width, width + TITLE_PADDING) };
  };
  const inWidth = (width: number) =>
    text.split("\n").flatMap((line) => wrap(line, width, fontSize));
  const room = before.width - TITLE_PADDING;
  const sizes = [sizeWith(text.split("\n")), sizeWith(inWidth(MAX_LINE)), sizeWith(inWidth(room))];
  const candidates = sizes
    .filter((size, i) => i > 0 || size.width <= Math.max(MAX_TITLE, room))
    .flatMap((size) => {
      const wider = size.box - before.width;
      const height = before.height + size.push;
      return [wider / 2, 0, wider].map((dx) => {
        return { size, box: { x: before.x - dx, y: before.y, width: size.box, height } };
      });
    });
  const found = firstFit(board, el, candidates);
  if (!found) throw noRoom(id);

  const { box, size } = found;
  const groups = board.around(el);
  setBox(board, id, box);
  for (const line of dividers)
    board.update(String(line.id), acrossBox(line, before, box, size.push));
  for (const part of rest) {
    const isCentered = part.textAlign === "center";
    const dx = isCentered ? centerOf(box)[0] - centerOf(before)[0] : box.x - before.x;
    const dy = num(part.y) >= divider - 1 ? size.push : 0;
    if (dx || dy) board.update(String(part.id), { x: num(part.x) + dx, y: num(part.y) + dy });
  }
  const lines = size.lines.join("\n");
  board.update(String(title.id), {
    text: lines,
    // A loose text has no box to break its lines, so the ones that it shows are the ones it has.
    originalText: title.containerId ? text : lines,
    fontSize,
    x: centerOf(box)[0] - size.width / 2,
    y: top,
    width: size.width,
    height: size.height,
  });
  growGroups(board, groups, box);
}

function acrossBox(line: El, before: Box, box: Box, push: number): El {
  const [x, y] = [num(line.x), num(line.y)];
  const path = pointsOf(line).map(([px, py]): Point => {
    const isLeft = x + px < before.x + before.width / 2;
    const edge = isLeft ? box.x - before.x : box.x + box.width - before.x - before.width;
    return [x + px + edge, y + py + push];
  });
  return pathOf(path);
}

function isDivider(el: El): boolean {
  return isLinear(el) && el.type === "line" && !endsOf(el).some(Boolean) && boxOf(el).height <= 2;
}
