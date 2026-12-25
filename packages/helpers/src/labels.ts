type RawElement = Record<string, unknown>;

const DEFAULT_FONT_SIZE = 20;
const EXCALIFONT = 5;
const LINE_HEIGHT = 1.25;
const PADDING = 5;
const CAN_HOLD_TEXT = ["rectangle", "diamond", "ellipse", "arrow"];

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
 * The label wins over a text that the element already holds. Expects validated elements and
 * does not change them.
 */
export function expandLabels(elements: unknown[]): unknown[] {
  const raw = elements as RawElement[];
  const texts = new Map(
    raw.filter((el) => el.type === "text" && !el.isDeleted).map((el) => [el.id, el]),
  );
  const replaced = new Set<RawElement>();

  const expanded = raw.flatMap((el) => {
    if (el.isDeleted || !("label" in el)) return [el];

    const { label, ...container } = el;
    const { text } = (label ?? {}) as RawElement;
    if (typeof text !== "string" || !text.trim()) return [container];

    const current = boundRefs(el)
      .map((ref) => texts.get(ref.id))
      .find(Boolean);
    if (current) replaced.add(current);

    return attachText(container, label as RawElement, current);
  });

  return expanded.filter((el) => !replaced.has(el));
}

function attachText(
  container: RawElement,
  label: RawElement,
  current: RawElement | undefined,
): RawElement[] {
  const holdsText = CAN_HOLD_TEXT.includes(container.type as string);
  const containerId = container.id ?? crypto.randomUUID();
  const textId = current?.id ?? crypto.randomUUID();
  const fontSize = positive(label.fontSize) ?? DEFAULT_FONT_SIZE;
  const originalText = label.text as string;
  const lines = wrap(originalText, fontSize, maxTextWidth(container, fontSize));
  const width = Math.max(...lines.map((line) => measure(line, fontSize)));
  const height = lines.length * fontSize * LINE_HEIGHT;

  const box = holdsText ? growToFit(container, height) : container;
  const center = centerOf(box);

  const text: RawElement = {
    ...current,
    type: "text",
    id: textId,
    x: center.x - width / 2,
    y: center.y - height / 2,
    width,
    height,
    angle: isLinear(container) ? 0 : (container.angle ?? 0),
    text: lines.join("\n"),
    originalText,
    fontSize,
    fontFamily: positive(label.fontFamily) ?? EXCALIFONT,
    lineHeight: LINE_HEIGHT,
    textAlign: "center",
    verticalAlign: "middle",
    autoResize: true,
    strokeColor: label.strokeColor ?? container.strokeColor ?? "#1e1e1e",
    opacity: container.opacity ?? 100,
    groupIds: container.groupIds ?? [],
    frameId: container.frameId ?? null,
    containerId: holdsText ? containerId : null,
  };
  if (!holdsText) return [container, text];

  const others = boundRefs(container).filter((ref) => ref.type !== "text");
  return [
    { ...box, id: containerId, boundElements: [...others, { type: "text", id: textId }] },
    text,
  ];
}

function boundRefs(el: RawElement): RawElement[] {
  return Array.isArray(el.boundElements) ? el.boundElements.filter(Boolean) : [];
}

function isLinear(el: RawElement): boolean {
  return el.type === "arrow" || el.type === "line";
}

function positive(value: unknown): number | undefined {
  return typeof value === "number" && value > 0 ? value : undefined;
}

/** The room that Excalidraw gives to a text inside each shape. */
function maxTextWidth(el: RawElement, fontSize: number): number {
  if (isLinear(el)) {
    let min = Infinity;
    let max = -Infinity;
    for (const [x] of el.points as [number, number][]) {
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
    return Math.max((max - min) * 0.7, fontSize * 11);
  }
  return Math.max((el.width as number) * innerRatio(el) - PADDING * 2, fontSize);
}

function innerRatio(el: RawElement): number {
  if (el.type === "ellipse") return Math.SQRT1_2;
  if (el.type === "diamond") return 0.5;
  return 1;
}

/** Excalidraw makes a shape taller when its text does not fit. */
function growToFit(el: RawElement, textHeight: number): RawElement {
  if (isLinear(el)) return el;
  const needed = Math.ceil((textHeight + PADDING * 2) / innerRatio(el));
  return needed > (el.height as number) ? { ...el, height: needed } : el;
}

function centerOf(el: RawElement): { x: number; y: number } {
  const x = el.x as number;
  const y = el.y as number;
  if (!isLinear(el)) {
    return { x: x + (el.width as number) / 2, y: y + (el.height as number) / 2 };
  }
  const points = el.points as [number, number][];
  const after = points[Math.floor(points.length / 2)];
  const before = points[Math.floor((points.length - 1) / 2)];
  return { x: x + (before[0] + after[0]) / 2, y: y + (before[1] + after[1]) / 2 };
}

function measure(text: string, fontSize: number): number {
  let hundredths = 0;
  for (const char of text) hundredths += advanceOf(char);
  return (hundredths * fontSize) / 100;
}

function advanceOf(char: string): number {
  const known = ADVANCES[char.charCodeAt(0) - 32];
  if (known !== undefined) return known;
  // An accented letter is as wide as its base letter; a combining mark on its own takes no room.
  if (/^\p{M}/u.test(char)) return 0;
  return ADVANCES[char.normalize("NFD").charCodeAt(0) - 32] ?? 100;
}

/** Keeps a running width, because measuring each longer line again is quadratic. */
function wrap(text: string, fontSize: number, maxWidth: number): string[] {
  const space = measure(" ", fontSize);

  return text.split("\n").flatMap((paragraph) => {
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
