import { areOfOtherImports, converterId, MAX_ID } from "./converter-ids.js";
import { findParticipants, type Participant } from "./participants.js";
import { quoteText } from "./quote.js";
import { MAX_ELEMENTS } from "./validator.js";

type RawElement = Record<string, unknown>;
type Box = { x: number; y: number; width: number; height: number };
type Point = [number, number];

interface Shape {
  id: string;
  type: string;
  box: Box;
  texts: string[];
  kind?: string;
  parent?: Shape;
  detail?: string;
  code?: string;
  guessedText?: boolean;
  isParticipant?: boolean;
}

interface Label {
  text: string;
  /** Near the arrow, but not attached to it. */
  guessed: boolean;
}

interface Link {
  id: string;
  from: Shape;
  to: Shape;
  heads: "->" | "<->" | "--";
  label?: Label;
  cardinality?: string;
  guessed: boolean;
  /** Whether an end was found through the line under a participant. */
  viaLifeline: boolean;
  isLine: boolean;
}

export interface DescribeOptions {
  /** The values of `customData.kind` to report. Any other is ignored. */
  kinds?: readonly string[];
}

const SHAPES = new Set([
  "rectangle",
  "ellipse",
  "diamond",
  "stickynote",
  "image",
  "frame",
  "magicframe",
  "embeddable",
  "iframe",
]);
const KNOWN = new Set([...SHAPES, "arrow", "line", "text", "freedraw"]);
const CARDINALITIES = new Set([
  "one",
  "many",
  "exactly_one",
  "one_or_many",
  "zero_or_one",
  "zero_or_many",
]);
// Anyone who can edit a board decides what it holds, so the work and the text have a limit.
const MAX_TEXT = 500;
const MAX_REFERENCE = 60;
const MAX_CODE = 3_000;
const MAX_LIFELINES = 200;
/** What the Mermaid converter calls a message, and the box with its number. */
const MESSAGE_ID = /^arrow(?:[:~]|$)/;
const NUMBER_ID = /^rectangle:\d+(?:~\d+)?$/;
const NEAR = 30;
const NEAR_LINE = 12;
const SLACK = 4;
const TITLE_BAND = 40;

export interface BoardDescription {
  text: string;
  /** What an element is, for a comment that points at it. */
  nameOf(elementId: string): string;
  /** Ids of the loose texts that were taken as the text of an element, from top to bottom. */
  looseTextsOf(elementId: string): readonly string[];
  /** Ids of the lines and arrows that were taken as connected to a shape. */
  linksOf(elementId: string): readonly string[];
  /** The participants of a sequence diagram. The text shows each one once. */
  participants: readonly Participant[];
}

/** What an agent wrote under the label of a box, in a text of its own. */
export function partOf(el: Record<string, unknown>): "detail" | "code" | undefined {
  const part = (el.customData as RawElement | null | undefined)?.part;
  return el.type === "text" && (part === "detail" || part === "code") ? part : undefined;
}

/** The description of `describeBoard`, alone. */
export function describeElements(elements: readonly unknown[], options?: DescribeOptions): string {
  return describeBoard(elements, options).text;
}

/**
 * Says in words what a board shows: its shapes, what is inside what, and what connects to what.
 *
 * A person leaves arrows that touch nothing and text beside a box. Those relations are taken from
 * what is near, and the description says that they are a guess.
 */
export function describeBoard(
  elements: readonly unknown[],
  { kinds = [] }: DescribeOptions = {},
): BoardDescription {
  const all = (elements as RawElement[]).filter(
    (el) => el && !el.isDeleted && typeof el.type === "string",
  );
  const live = all.slice(0, MAX_ELEMENTS);
  const participants = findParticipants(live);
  // Every part of a participant, except the shape that stands for it.
  const participantOf = new Map<string, string>();
  for (const { id, figures, lifeline, markIds } of participants) {
    const parts = figures.flatMap((figure) => [...figure.partIds, figure.textId ?? id]);
    for (const part of [...parts, lifeline.id, ...markIds]) participantOf.set(part, id);
    participantOf.delete(id);
  }
  const apart = live.filter((el) => !participantOf.has(idOf(el)));
  let shapes = apart.filter((el) => SHAPES.has(String(el.type))).map((el) => toShape(el, kinds));
  nest(shapes);

  const linear = apart.filter((el) => el.type === "arrow" || el.type === "line");
  const texts = apart.filter((el) => el.type === "text" && textOf(el));
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  // An arrow can also start at a text that has no box.
  const standalone = new Map(
    texts.filter((el) => !el.containerId).map((el) => [idOf(el), toShape(el, kinds)]),
  );

  // The Mermaid converter draws the title of a group as a box of its own.
  const titles = new Set(
    shapes.filter((shape) => shape.parent && shape.parent.id === titled(shape.id)),
  );
  const labels = new Map<unknown, Label>();
  const loose: RawElement[] = [];
  const looseTexts = new Map<string, string[]>();
  // A comment can point at a text, but it is about the shape or the arrow that shows it.
  const ownerOf = new Map(participantOf);
  const elementOf = new Map(all.map((el) => [idOf(el), el]));
  for (const { id, figures } of participants) {
    const shape = byId.get(id);
    if (!shape) continue;
    shape.isParticipant = true;
    const name = elementOf.get(figures[0].textId ?? "");
    if (name && textOf(name)) shape.texts.push(textOf(name));
    if (name && !name.containerId) addTo(looseTexts, id, idOf(name));
  }
  const linearIds = new Set(linear.map((el) => el.id));
  for (const text of texts) {
    const owner = byId.get(text.containerId as string);
    if (owner || linearIds.has(text.containerId)) {
      ownerOf.set(idOf(text), String(text.containerId));
    }
    if (owner) owner.texts.unshift(textOf(text));
    else if (linearIds.has(text.containerId)) {
      labels.set(text.containerId, { text: textOf(text), guessed: false });
    } else loose.push(text);
  }
  for (const title of titles) {
    title.parent!.texts.unshift(...title.texts);
    ownerOf.set(title.id, title.parent!.id);
  }
  shapes = shapes.filter((shape) => !titles.has(shape));

  const attached = new Set(
    linear.flatMap((el) => [boundId(el.startBinding), boundId(el.endBinding)]),
  );
  const free = placeTexts(
    loose.filter((text) => !attached.has(idOf(text))),
    shapes,
    linear,
    labels,
    (ownerId, textId) => {
      addTo(looseTexts, ownerId, textId);
      // A comment on the detail of a box is about the box.
      if (partOf(elementOf.get(textId) ?? {})) ownerOf.set(textId, ownerId);
    },
  );
  const asNodes = [...standalone.values()].filter((shape) => attached.has(shape.id));
  for (const shape of asNodes) byId.set(shape.id, shape);

  const known = participants.flatMap(({ id, lifeline }): Lifeline[] => {
    const owner = byId.get(id);
    return owner ? [{ id: lifeline.id, line: [lifeline.from, lifeline.to], owner }] : [];
  });
  const lifelines = [...known, ...findLifelines(linear, shapes)];
  const links: Link[] = [];
  const places = splitByContent(shapes);
  let [looseArrows, looseLines] = [0, 0];
  for (const el of linear) {
    const label = labels.get(el.id);
    const link = toLink(el, byId, places, { known, all: lifelines }, label);
    if (typeof link === "object") {
      links.push(link);
      continue;
    }
    if (label) free.push({ text: label.text });
    if (el.type === "arrow") looseArrows++;
    else if (link !== "divider") looseLines++;
  }

  // The other lines of a sequence diagram are frames and lifelines.
  const isSequence = known.length > 0 || links.some((link) => link.viaLifeline);
  const shown = isSequence ? links.filter((link) => !link.isLine) : links;

  const { text, names } = write([...shapes, ...asNodes], shown, free, {
    "Arrows that connect nothing": looseArrows,
    "Lines that connect nothing": looseLines + links.length - shown.length,
    "Freehand drawings": live.filter((el) => el.type === "freedraw").length,
    "Elements of another type": live.filter((el) => !KNOWN.has(String(el.type))).length,
    "Elements left out, because the board is too large": all.length - live.length,
  });

  const linksOf = new Map<string, string[]>();
  for (const { id, from, to } of shown) {
    for (const end of new Set([from.id, to.id])) addTo(linksOf, end, id);
  }
  for (const { id, owner } of lifelines) addTo(linksOf, owner.id, id);

  const nameOf = (id: string): string => {
    // The title of a group has its own text, so this can take two steps.
    const inner = ownerOf.get(id) ?? id;
    const target = ownerOf.get(inner) ?? inner;
    const el = elementOf.get(target);
    if (!el) return "something that is no longer on the board";
    const type = KNOWN.has(String(el.type)) ? String(el.type) : "element";
    return (
      names.get(target) ?? (el.type === "text" ? `the text ${quote(textOf(el))}` : `one ${type}`)
    );
  };
  return {
    text,
    nameOf,
    looseTextsOf: (id) => looseTexts.get(id) ?? [],
    linksOf: (id) => linksOf.get(id) ?? [],
    participants,
  };
}

function addTo(lists: Map<string, string[]>, key: string, value: string): void {
  const list = lists.get(key);
  if (list) list.push(value);
  else lists.set(key, [value]);
}

function titled(id: string): string | undefined {
  return id.endsWith("__title") ? id.slice(0, -"__title".length) : undefined;
}

function toShape(el: RawElement, kinds: readonly string[]): Shape {
  const own = el.type === "text" ? textOf(el) : typeof el.name === "string" ? el.name.trim() : "";
  const kind = (el.customData as RawElement | null | undefined)?.kind;
  return {
    id: idOf(el),
    type: String(el.type),
    box: boxOf(el),
    texts: own ? [own] : [],
    kind: kinds.find((known) => known === kind),
  };
}

/** The parent of a shape is the smallest one that holds it whole. */
function nest(shapes: Shape[]): void {
  const bySize = [...shapes].sort((a, b) => area(a.box) - area(b.box));
  for (const [i, shape] of bySize.entries()) {
    shape.parent = bySize.slice(i + 1).find((other) => {
      return area(other.box) > area(shape.box) && holds(other.box, shape.box);
    });
  }
}

/** Gives each text without a container to the shape or the arrow it belongs to. */
function placeTexts(
  texts: RawElement[],
  shapes: Shape[],
  linear: RawElement[],
  labels: Map<unknown, Label>,
  onPlaced: (ownerId: string, textId: string) => void,
): { text: string; inside?: Shape }[] {
  const parents = new Set(shapes.map((shape) => shape.parent));
  const free: { text: string; inside?: Shape }[] = [];
  const inOrder = [...texts].sort((a, b) => boxOf(a).y - boxOf(b).y || boxOf(a).x - boxOf(b).x);

  for (const el of inOrder) {
    const text = textOf(el);
    const box = boxOf(el);
    const center: Point = [box.x + box.width / 2, box.y + box.height / 2];
    const inside = smallest(shapes.filter((shape) => distance(center, shape.box) === 0));

    if (inside && !parents.has(inside)) {
      const part = partOf(el);
      // The spaces at the start of a code are part of it.
      const written = String(el.originalText ?? el.text).trimEnd();
      if (part && inside[part] === undefined) inside[part] = written;
      else inside.texts.push(text);
      onPlaced(inside.id, idOf(el));
      continue;
    }
    if (inside && inside.texts.length === 0 && box.y - inside.box.y < TITLE_BAND) {
      inside.texts.push(text);
      onPlaced(inside.id, idOf(el));
      continue;
    }

    const arrow = nearest(
      linear.filter((line) => line.type === "arrow" && !labels.has(line.id)),
      (line) => gapToMiddle(box, line),
    );
    const shape = nearest(
      shapes.filter((other) => other.texts.length === 0 && other !== inside),
      (other) => gap(box, other.box),
    );
    if (arrow && arrow.distance <= (shape?.distance ?? Infinity)) {
      labels.set(arrow.item.id, { text, guessed: true });
      onPlaced(idOf(arrow.item), idOf(el));
    } else if (shape) {
      shape.item.texts.push(text);
      onPlaced(shape.item.id, idOf(el));
      shape.item.guessedText = true;
    } else {
      free.push({ text, inside });
    }
  }
  return free;
}

type Lifeline = { id: string; line: [Point, Point]; owner: Shape };

/** In a sequence diagram the arrows end at the line under a participant, not at its box. */
function findLifelines(linear: RawElement[], shapes: Shape[]): Lifeline[] {
  const lifelines: Lifeline[] = [];
  const named = shapes.filter((shape) => shape.texts.length > 0);
  for (const el of linear) {
    if (lifelines.length === MAX_LIFELINES) break;
    if (el.type !== "line") continue;
    const line = endsOf(el);
    const [start, end] = line;
    if (Math.abs(start[0] - end[0]) > SLACK || Math.abs(start[1] - end[1]) < NEAR) continue;
    const owner = nearest(
      named,
      (shape) => Math.min(distance(start, shape.box), distance(end, shape.box)),
      NEAR_LINE,
    );
    if (owner) lifelines.push({ id: idOf(el), line, owner: owner.item });
  }
  return lifelines;
}

function toLink(
  el: RawElement,
  byId: Map<string, Shape>,
  places: Places,
  lifelines: { known: Lifeline[]; all: Lifeline[] },
  label: Label | undefined,
): Link | "divider" | "loose" {
  const [first, last] = endsOf(el);
  let guessed = false;
  let viaLifeline = false;
  const endAt = (binding: unknown, point: Point): Shape | undefined => {
    const boundTo = boundId(binding);
    const bound = boundTo && byId.get(boundTo);
    if (bound) return bound;
    guessed = true;
    const lifelineAt = (lines: Lifeline[], at: Point) =>
      nearest(lines, ({ line }) => distanceToSegment(at, line), NEAR_LINE);
    const at = shapeAt(point, places, 0);
    // The number of a message is over the line where the message starts.
    const isNumber = at && NUMBER_ID.test(converterId(at.id));
    // In a sequence diagram, a shape with the whole message in it is the color behind it.
    const other = point === first ? last : first;
    const isBehind = at && lifelines.known.length > 0 && distance(other, at.box) === 0;
    const isMessage = lifelines.known.length > 0 && MESSAGE_ID.test(converterId(idOf(el)));
    const touched = isNumber || isBehind || isMessage ? undefined : at;
    if (touched) return touched;
    const from = isNumber ? centerOf(at.box) : point;
    const known = isMessage
      ? lifelines.known.filter(({ id }) => !areOfOtherImports(id, idOf(el)))
      : lifelines.known;
    const lifeline = lifelineAt(known, from) ?? lifelineAt(lifelines.all, point);
    if (!lifeline && at) return at;
    if (!lifeline) return shapeAt(point, places, NEAR);
    viaLifeline = true;
    return lifeline.item.owner;
  };

  const start = endAt(el.startBinding, first);
  const end = endAt(el.endBinding, last);
  if (!start || !end) return "loose";
  if (start === end && el.type === "line") return "divider";
  // An arrow from a shape to itself is only sure when it is bound, or in a sequence diagram.
  if (start === end && guessed && !viaLifeline) return "loose";
  if (guessed && (isInside(start, end) || isInside(end, start))) return "loose";

  const [head, tail] = [Boolean(el.endArrowhead), Boolean(el.startArrowhead)];
  // An arrow that was sent without heads gets one at its end when the board opens it.
  const pointsToEnd = head || (el.type === "arrow" && el.endArrowhead === undefined);
  const isLine = el.type === "line";
  const base = { id: idOf(el), label, guessed, viaLifeline, isLine };
  const cardinality = cardinalityOf(el);
  if (cardinality) return { from: start, to: end, heads: "--", cardinality, ...base };
  if (pointsToEnd && tail) return { from: start, to: end, heads: "<->", ...base };
  if (pointsToEnd) return { from: start, to: end, heads: "->", ...base };
  if (tail) return { from: end, to: start, heads: "->", ...base };
  return { from: start, to: end, heads: "--", ...base };
}

/** The heads of an entity relationship say how many, not a direction. */
function cardinalityOf(el: RawElement): string | undefined {
  const [from, to] = [el.startArrowhead, el.endArrowhead].map((head) => {
    const [, many] = /^(?:crowfoot|cardinality)_(.+)$/.exec(String(head)) ?? [];
    return many && CARDINALITIES.has(many) ? many.replaceAll("_", " ") : undefined;
  });
  return from || to ? `${from ?? "zero or one"} to ${to ?? "zero or one"}` : undefined;
}

type Places = { parents: Shape[]; leaves: Shape[] };

function splitByContent(shapes: Shape[]): Places {
  const holders = new Set(shapes.map((shape) => shape.parent));
  return {
    parents: shapes.filter((shape) => holders.has(shape)),
    leaves: shapes.filter((shape) => !holders.has(shape)),
  };
}

/** A point deep inside a box that holds others belongs to none of them. */
function shapeAt(point: Point, { parents, leaves }: Places, limit: number): Shape | undefined {
  const leaf = nearest(leaves, (shape) => distance(point, shape.box), limit);
  if (leaf) return leaf.item;
  return nearest(parents, (shape) => distanceToBorder(point, shape.box), limit)?.item;
}

function write(
  shapes: Shape[],
  links: Link[],
  free: { text: string; inside?: Shape }[],
  skipped: Record<string, number>,
): { text: string; names: Map<string, string> } {
  const parents = new Set(shapes.map((shape) => shape.parent));
  const describe = (shape: Shape, limit: number) => {
    const text = shape.texts.join("\n");
    return `${text ? quote(text, limit) : "(no text)"} [${shownId(shape.id)}]`;
  };
  const names = new Map(shapes.map((shape) => [shape, describe(shape, MAX_REFERENCE)]));
  const name = (shape: Shape) => names.get(shape)!;

  // A note says something about the shape that it is tied to, so the line between them is not news.
  const isNote = ({ type }: Shape) => type === "stickynote";
  const ties = links.filter(({ from, to, heads, label, guessed }) => {
    return heads === "--" && !label && !guessed && isNote(from) !== isNote(to);
  });
  const shapeLines = shapes.map((shape) => {
    const facts: string[] = [shape.type];
    if (shape.isParticipant) facts.push("participant");
    if (shape.kind) facts.push(shape.kind);
    if (parents.has(shape)) facts.push("holds other shapes");
    if (shape.parent) facts.push(`inside ${name(shape.parent)}`);
    for (const { from, to } of isNote(shape) ? ties : []) {
      if (from === shape || to === shape) facts.push(`about ${name(from === shape ? to : from)}`);
    }
    if (shape.detail) facts.push(`detail ${quote(shape.detail)}`);
    if (shape.code) facts.push(`code ${quote(shape.code, MAX_CODE)}`);
    if (shape.guessedText) facts.push("text guessed: it is beside the shape");
    return `- ${describe(shape, MAX_TEXT)}: ${facts.join(", ")}`;
  });
  const linkLines = links
    .filter((link) => !ties.includes(link))
    .map(({ id, from, to, heads, label, cardinality, guessed }) => {
      const many = cardinality ? ` (${cardinality})` : "";
      const text = (label ? `: ${quote(label.text)}` : "") + many;
      const unsure = label?.guessed ? " (text guessed: it is near the arrow)" : "";
      const doubt = guessed ? " (connection guessed: near them, not attached)" : "";
      return `- ${name(from)} ${heads} ${name(to)}${text}${unsure}${doubt}, id [${shownId(id)}]`;
    });
  const textLines = free.map(({ text, inside }) => {
    return `- ${quote(text)}${inside ? ` inside ${name(inside)}` : ""}`;
  });
  const skippedLines = Object.entries(skipped)
    .filter(([, count]) => count > 0)
    .map(([what, count]) => `- ${what}: ${count}`);

  const sections = [
    ["Shapes", shapeLines],
    ["Connections", linkLines],
    ["Other text", textLines],
    ["Not described", skippedLines],
  ] as const;
  const written = sections.filter(([, lines]) => lines.length > 0);
  const text = written.map(([title, lines]) => `${title}:\n${lines.join("\n")}`).join("\n\n");
  const byId = new Map(shapes.map((shape) => [shape.id, name(shape)]));
  for (const { id, from, to, heads } of links) {
    byId.set(id, `the connection ${name(from)} ${heads} ${name(to)}`);
  }
  return { text: text || "The board is empty.", names: byId };
}

function quote(text: string, limit = MAX_TEXT): string {
  return quoteText(text.length > limit ? `${text.slice(0, limit)}…` : text);
}

/** An id that could read as a sentence is quoted too, because it also comes from the board. */
export function shownId(id: string): string {
  if (/^[\w./:~>-]{1,64}$/.test(id)) return id;
  return id.length > MAX_ID ? "id too long" : quoteText(id);
}

function idOf(el: RawElement): string {
  return typeof el.id === "string" ? el.id : "";
}

function textOf(el: RawElement): string {
  const text = typeof el.originalText === "string" ? el.originalText : el.text;
  return typeof text === "string" ? text.trim() : "";
}

function boundId(binding: unknown): string | undefined {
  const id = (binding as RawElement | null | undefined)?.elementId;
  return typeof id === "string" ? id : undefined;
}

function boxOf(el: RawElement): Box {
  const [width, height] = [num(el.width), num(el.height)];
  return {
    x: num(el.x) + Math.min(width, 0),
    y: num(el.y) + Math.min(height, 0),
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

function centerOf({ x, y, width, height }: Box): Point {
  return [x + width / 2, y + height / 2];
}

function pointOf(el: RawElement, point: unknown): Point {
  const [x, y] = Array.isArray(point) ? (point as unknown[]) : [];
  return [num(el.x) + num(x), num(el.y) + num(y)];
}

function endsOf(el: RawElement): [Point, Point] {
  const points = Array.isArray(el.points) ? (el.points as unknown[]) : [];
  if (points.length > 1) return [pointOf(el, points[0]), pointOf(el, points.at(-1))];
  return [pointOf(el, [0, 0]), pointOf(el, [el.width, el.height])];
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function area({ width, height }: Box): number {
  return width * height;
}

function holds(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x - SLACK &&
    inner.y >= outer.y - SLACK &&
    inner.x + inner.width <= outer.x + outer.width + SLACK &&
    inner.y + inner.height <= outer.y + outer.height + SLACK
  );
}

function isInside(shape: Shape, other: Shape): boolean {
  for (let parent = shape.parent; parent; parent = parent.parent) {
    if (parent === other) return true;
  }
  return false;
}

function smallest(shapes: Shape[]): Shape | undefined {
  return shapes.reduce<Shape | undefined>(
    (best, shape) => (!best || area(shape.box) < area(best.box) ? shape : best),
    undefined,
  );
}

function nearest<T>(
  items: T[],
  distanceOf: (item: T) => number,
  limit = NEAR,
): { item: T; distance: number } | undefined {
  let best: { item: T; distance: number } | undefined;
  for (const item of items) {
    const distance = distanceOf(item);
    if (distance <= limit && distance < (best?.distance ?? Infinity)) best = { item, distance };
  }
  return best;
}

/** `Math.hypot` guards against overflow, and is several times slower. */
function hypotenuse(dx: number, dy: number): number {
  return Math.sqrt(dx * dx + dy * dy);
}

function distance([x, y]: Point, box: Box): number {
  const dx = Math.max(box.x - x, 0, x - box.x - box.width);
  const dy = Math.max(box.y - y, 0, y - box.y - box.height);
  return hypotenuse(dx, dy);
}

function distanceToBorder(point: Point, box: Box): number {
  const outside = distance(point, box);
  if (outside > 0) return outside;
  const [x, y] = point;
  return Math.min(x - box.x, box.x + box.width - x, y - box.y, box.y + box.height - y);
}

function gap(a: Box, b: Box): number {
  const dx = Math.max(b.x - a.x - a.width, 0, a.x - b.x - b.width);
  const dy = Math.max(b.y - a.y - a.height, 0, a.y - b.y - b.height);
  return hypotenuse(dx, dy);
}

/** Text near the end of an arrow is more likely about the shape there, so the middle counts. */
function gapToMiddle(box: Box, el: RawElement): number {
  const [start, end] = endsOf(el);
  const points = Array.isArray(el.points) ? el.points : [];
  const middle: Point =
    points.length > 2
      ? pointOf(el, points[Math.floor(points.length / 2)])
      : [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  return distance(middle, box);
}

function distanceToSegment([x, y]: Point, [a, b]: [Point, Point]): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const along = length ? ((x - a[0]) * dx + (y - a[1]) * dy) / length : 0;
  const t = Math.min(1, Math.max(0, along));
  return hypotenuse(x - a[0] - t * dx, y - a[1] - t * dy);
}
