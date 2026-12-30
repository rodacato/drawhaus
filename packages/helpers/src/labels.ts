type RawElement = Record<string, unknown>;

const DEFAULT_FONT_SIZE = 20;
/** What a text that does not fit tries, from the largest. */
export const SMALLER_FONT_SIZES = [16, 12];
const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 100;
const EXCALIFONT = 5;
const LINE_HEIGHT = 1.25;
const PADDING = 5;
const NOTE_PADDING = 16;
const NOTE_FOOTER = 20;
const NOTE_MIN_SIZE = 75;
const NOTE_MIN_FONT_SIZE = 16;
const CAN_HOLD_TEXT = ["rectangle", "stickynote", "diamond", "ellipse", "arrow"];

// Advance of each printable ASCII character in Excalifont, in hundredths of the font size.
const ADVANCES = [
  40, 31, 37, 78, 72, 93, 72, 22, 44, 40, 53, 55, 26, 41, 27, 56, 66, 43, 70, 61, 59, 62, 64, 56,
  64, 63, 26, 30, 55, 55, 55, 47, 83, 68, 76, 63, 78, 71, 66, 78, 57, 55, 57, 61, 54, 77, 63, 77,
  70, 77, 74, 62, 86, 73, 59, 79, 63, 56, 83, 47, 59, 50, 51, 67, 60, 58, 56, 50, 61, 54, 50, 56,
  57, 24, 33, 53, 23, 66, 53, 60, 54, 54, 41, 54, 55, 55, 53, 69, 59, 53, 57, 50, 30, 54, 67,
];

/**
 * Replaces the `label` of each element with the text element that the board draws. Excalidraw
 * ignores `label` when it loads a scene, so an element that keeps it shows no text.
 *
 * An element that already holds a text keeps it and only loses the label: scenes saved before
 * labels were expanded still carry them, and someone may have typed over the empty shape.
 *
 * Expects validated elements and does not change them. `textIdFor` names each new text after its
 * container; without it the ids are random.
 */
export function expandLabels(
  elements: unknown[],
  textIdFor: (containerId: unknown) => string = () => crypto.randomUUID(),
): unknown[] {
  const raw = elements as RawElement[];
  const texts = raw.filter((el) => el.type === "text" && !el.isDeleted);
  const textIds = new Set<unknown>(texts.map((el) => el.id).filter(isId));
  const containerIds = new Set<unknown>(texts.map((el) => el.containerId).filter(isId));

  return raw.flatMap((el) => {
    if (el.isDeleted || !("label" in el)) return [el];

    const { label, ...container } = el;
    const { text } = (label ?? {}) as RawElement;
    const holdsText = containerIds.has(el.id) || boundRefs(el).some((ref) => textIds.has(ref.id));
    if (holdsText || typeof text !== "string" || !text.trim()) return [container];

    return attachText(container, label as RawElement, textIdFor);
  });
}

function attachText(
  element: RawElement,
  label: RawElement,
  textIdFor: (containerId: unknown) => string,
): RawElement[] {
  const container = isNote(element) ? withNoteSize(element) : element;
  const holdsText = canHoldText(container);
  const containerId = container.id ?? crypto.randomUUID();
  const textId = textIdFor(containerId);
  const { lines, fontSize, requested, width, height } = layOut(container, label);
  const box = holdsText ? growToFit(container, height) : container;
  const position = positionOf(label);
  const atTop = holdsText && !isLinear(container) && label.verticalAlign === "top";
  const center = centerOf(box, height, position);

  const text: RawElement = {
    type: "text",
    id: textId,
    x: center.x - width / 2,
    y: atTop ? (box.y as number) + insetTop(box) : center.y - height / 2,
    width,
    height,
    angle: isLinear(container) ? 0 : (container.angle ?? 0),
    text: lines.join("\n"),
    originalText: label.text,
    fontSize,
    ...(isNote(container) && { baseFontSize: requested }),
    ...(!isNote(container) &&
      fontSize < requested && { customData: { shrunk: { from: requested, to: fontSize } } }),
    fontFamily: EXCALIFONT,
    lineHeight: LINE_HEIGHT,
    textAlign: "center",
    verticalAlign: atTop ? "top" : "middle",
    autoResize: true,
    strokeColor: label.strokeColor ?? container.strokeColor ?? "#1e1e1e",
    opacity: container.opacity ?? 100,
    groupIds: container.groupIds ?? [],
    frameId: container.frameId ?? null,
    containerId: holdsText ? containerId : null,
    ...(isLinear(container) && position !== undefined && { labelPosition: position }),
  };
  if (!holdsText) return [container, text];

  // The board takes the first text of the list, so one that no longer exists would hide this one.
  const others = boundRefs(container).filter((ref) => ref.type !== "text");
  const boundElements = [...others, { type: "text", id: textId }];
  return [{ ...box, id: containerId, boundElements }, text];
}

/**
 * The size that a text had before it was made smaller to fit. A person who then picks a size makes
 * it their own, so the mark only counts while the text still has the size that it was given.
 */
export function fontSizeBeforeFit(text: RawElement): number | undefined {
  const shrunk = (text.customData as RawElement | null | undefined)?.shrunk as
    RawElement | null | undefined;
  return shrunk && shrunk.to === text.fontSize ? positive(shrunk.from) : undefined;
}

/**
 * Prefers a smaller font to a taller shape or a broken word: the client placed its arrows and the other shapes
 * around the size that it sent.
 */
function layOut(container: RawElement, label: RawElement) {
  const wanted = positive(label.fontSize) ?? DEFAULT_FONT_SIZE;
  const requested = Math.min(Math.max(wanted, MIN_FONT_SIZE), MAX_FONT_SIZE);
  const smallest = isNote(container) ? NOTE_MIN_FONT_SIZE : 0;
  const smaller = SMALLER_FONT_SIZES.filter((size) => size < requested && size >= smallest);
  const sizes = [requested, ...smaller];

  for (const fontSize of sizes) {
    const maxWidth = maxTextWidth(container, fontSize);
    const lines = wrap(label.text as string, fontSize, maxWidth);
    const height = lines.length * fontSize * LINE_HEIGHT;
    const breaksWord = longestWord(label.text as string, fontSize) > maxWidth;
    const fits = !breaksWord && growToFit(container, height) === container;
    if (fits || fontSize === sizes.at(-1)) {
      let width = 0;
      for (const line of lines) width = Math.max(width, measure(line, fontSize));
      return { lines, fontSize, requested, width, height };
    }
  }
  throw new Error("unreachable: the last font size always returns");
}

function canHoldText(el: RawElement): boolean {
  return CAN_HOLD_TEXT.includes(el.type as string);
}

function isId(value: unknown): value is string {
  return typeof value === "string";
}

function boundRefs(el: RawElement): RawElement[] {
  return Array.isArray(el.boundElements) ? el.boundElements.filter(Boolean) : [];
}

function isNote(el: RawElement): boolean {
  return el.type === "stickynote";
}

/** The board keeps `baseHeight` as the height that the note returns to when its text shrinks. */
function withNoteSize(el: RawElement): RawElement {
  const height = Math.max(el.height as number, NOTE_MIN_SIZE);
  const width = Math.max(el.width as number, NOTE_MIN_SIZE);
  return { ...el, width, height, baseHeight: positive(el.baseHeight) ?? height };
}

function isLinear(el: RawElement): boolean {
  return el.type === "arrow" || el.type === "line";
}

function positive(value: unknown): number | undefined {
  return typeof value === "number" && value > 0 ? value : undefined;
}

/** The room that Excalidraw gives to a text inside each shape. A free text has no limit. */
function maxTextWidth(el: RawElement, fontSize: number): number {
  if (!canHoldText(el)) return Infinity;
  if (isLinear(el)) {
    let min = Infinity;
    let max = -Infinity;
    for (const [x] of el.points as [number, number][]) {
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
    return Math.max((max - min) * 0.7, fontSize * 11);
  }
  return Math.max((el.width as number) * innerRatio(el) - paddingOf(el) * 2, fontSize);
}

function paddingOf(el: RawElement): number {
  return isNote(el) ? NOTE_PADDING : PADDING;
}

function innerRatio(el: RawElement): number {
  if (el.type === "ellipse") return Math.SQRT1_2;
  if (el.type === "diamond") return 0.5;
  return 1;
}

/** How far below the top of the shape its text can start. */
function insetTop(el: RawElement): number {
  return paddingOf(el) + ((el.height as number) * (1 - innerRatio(el))) / 2;
}

/** A note shows its date at the bottom. */
function footerOf(el: RawElement): number {
  return isNote(el) ? NOTE_FOOTER : 0;
}

/** Excalidraw makes a shape taller when its text does not fit. */
function growToFit(el: RawElement, textHeight: number): RawElement {
  if (isLinear(el)) return el;
  const needed = Math.ceil((textHeight + paddingOf(el) * 2 + footerOf(el)) / innerRatio(el));
  return needed > (el.height as number) ? { ...el, height: needed } : el;
}

function centerOf(el: RawElement, textHeight: number, position?: number): { x: number; y: number } {
  const x = el.x as number;
  const y = el.y as number;
  if (!isLinear(el)) {
    const height = el.height as number;
    const lowest = height - paddingOf(el) - footerOf(el) - textHeight / 2;
    const middle = isNote(el) ? Math.min(height / 2, lowest) : height / 2;
    return { x: x + (el.width as number) / 2, y: y + middle };
  }
  const points = el.points as [number, number][];
  const [dx, dy] = position === undefined ? middleOf(points) : pointAlong(points, position);
  return { x: x + dx, y: y + dy };
}

/** Where the text of an arrow goes, from 0 at its start to 1 at its end. */
function positionOf(label: RawElement): number | undefined {
  const position = label.labelPosition;
  return typeof position === "number" && position >= 0 && position <= 1 ? position : undefined;
}

function middleOf(points: [number, number][]): [number, number] {
  const after = points[Math.floor(points.length / 2)];
  const before = points[Math.floor((points.length - 1) / 2)];
  return [(before[0] + after[0]) / 2, (before[1] + after[1]) / 2];
}

function pointAlong(points: [number, number][], position: number): [number, number] {
  const lengths = points
    .slice(1)
    .map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  let left = lengths.reduce((sum, length) => sum + length, 0) * position;
  for (const [i, length] of lengths.entries()) {
    if (length > 0 && left <= length) {
      const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]];
      return [x0 + ((x1 - x0) * left) / length, y0 + ((y1 - y0) * left) / length];
    }
    left -= length;
  }
  return points[points.length - 1] ?? [0, 0];
}

/** The width of a line of text in Excalifont, close to what the board measures. */
export function measure(text: string, fontSize: number): number {
  let hundredths = 0;
  for (const char of text) hundredths += advanceOf(char);
  return (hundredths * fontSize) / 100;
}

const otherAdvances = new Map<string, number>();

function advanceOf(char: string): number {
  const known = ADVANCES[char.charCodeAt(0) - 32] ?? otherAdvances.get(char);
  if (known !== undefined) return known;

  const advance = readAdvance(char);
  otherAdvances.set(char, advance);
  return advance;
}

function readAdvance(char: string): number {
  // An accented letter is as wide as its base letter; a combining mark on its own takes no room.
  if (/^\p{M}/u.test(char)) return 0;
  return ADVANCES[char.normalize("NFD").charCodeAt(0) - 32] ?? 100;
}

function longestWord(text: string, fontSize: number): number {
  let longest = 0;
  for (const word of text.split(/[ \n]/)) longest = Math.max(longest, measure(word, fontSize));
  return longest;
}

/** Keeps a running width, because measuring each longer line again is quadratic. */
function wrap(text: string, fontSize: number, maxWidth: number): string[] {
  const space = measure(" ", fontSize);

  return text.split("\n").flatMap((paragraph) => {
    if (!paragraph) return [paragraph];

    const lines: string[] = [];
    let line = "";
    let lineWidth = 0;
    const breakLine = () => {
      if (line) lines.push(line);
      line = "";
      lineWidth = 0;
    };

    for (const word of paragraph.split(" ")) {
      const wordWidth = measure(word, fontSize);
      if (line && lineWidth + space + wordWidth <= maxWidth) {
        line += ` ${word}`;
        lineWidth += space + wordWidth;
        continue;
      }
      breakLine();
      if (wordWidth <= maxWidth) {
        line = word;
        lineWidth = wordWidth;
        continue;
      }
      for (const char of word) {
        const charWidth = measure(char, fontSize);
        if (lineWidth + charWidth > maxWidth) breakLine();
        line += char;
        lineWidth += charWidth;
      }
    }
    return [...lines, line];
  });
}
