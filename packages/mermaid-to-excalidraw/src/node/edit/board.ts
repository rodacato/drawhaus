import { describeBoard, MAX_ELEMENTS, quoteText, type BoardDescription } from "@drawhaus/helpers";
import { DiagramCodeError } from "../convert.js";
import { boxOf, holds, type Box, type El } from "./geometry.js";
import { findTerminals, type Terminals } from "./terminals.js";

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

export const isShape = (el: El) => SHAPES.has(String(el.type));
export const isLinear = (el: El) => el.type === "arrow" || el.type === "line";
export const isFrame = (el: El) => el.type === "frame" || el.type === "magicframe";
export const isLooseText = (el: El) => el.type === "text" && !el.containerId;

// Anyone who can edit a board decides what it holds, and this runs in the thread of the server.
const MAX_POINTS = 50_000;
const MAX_TIME_MS = 1_000;
// Far beyond any board. With larger numbers a step of some pixels changes nothing.
const MAX_COORDINATE = 10_000_000;

/** The parts that the Mermaid converter draws apart from the shape they belong to. */
const PARTS = ["__title", "__inner"];

/** What changed in an element that was already there, and the version that it changed from. */
export type ElementPatch = { from: number; patch: El };

export interface BoardDelta {
  patches: Record<string, ElementPatch>;
  removedIds: string[];
  addedIds: string[];
}

/** An id of the board or of the agent, for a message. It cannot pass for a line of the message. */
export const quoteId = (id: unknown) => quoteText(String(id), 200);

export const noRoom = (id: unknown) =>
  new DiagramCodeError(`There is no room for that text in ${quoteId(id)}. Use a shorter one.`);

/** The elements of a scene, with the ways to find and replace them that an edit needs. */
export class Board {
  private elements: El[];
  private places = new Map<string, number>();
  private readonly removed = new Set<string>();
  private readonly patches = new Map<string, ElementPatch>();
  private readonly added = new Set<string>();
  private readonly deadline: number;
  /** How the board reads before the edit, the same as in `view`. */
  readonly seen: BoardDescription;
  private terminals?: Map<string, Terminals>;

  constructor(elements: readonly unknown[]) {
    this.elements = (elements as El[]).filter(
      (el) => el && typeof el.type === "string" && !el.isDeleted,
    );
    this.index();
    const points = this.elements.reduce((sum, el) => sum + (isLinear(el) ? countPoints(el) : 0), 0);
    if (this.elements.length > MAX_ELEMENTS || points > MAX_POINTS) {
      throw new DiagramCodeError("The board is too large to edit. Redraw it, or split it.");
    }
    const far = this.elements.find(isTooFar);
    if (far)
      throw new DiagramCodeError(`${quoteId(far.id)} is too large or too far to edit the board.`);
    this.seen = describeBoard(this.elements);
    this.deadline = performance.now() + MAX_TIME_MS;
  }

  /** Whether what can be left out has to stop, so that the rest of the edit still ends in time. */
  isHalfTimeGone(): boolean {
    return performance.now() > this.deadline - MAX_TIME_MS / 2;
  }

  /** Every step that goes over the whole board calls this, so no edit holds the server for long. */
  checkTime(): void {
    if (performance.now() < this.deadline) return;
    throw new DiagramCodeError(
      "This edit takes too long on this board. Send fewer changes at a time.",
    );
  }

  /** For the boards that are open: what to change on them, so they keep the rest. */
  delta(): BoardDelta {
    return {
      patches: Object.fromEntries(this.patches),
      removedIds: [...this.removed],
      addedIds: [...this.added],
    };
  }

  all(): readonly El[] {
    return this.elements;
  }

  has(id: string): boolean {
    return this.places.has(id);
  }

  get(id: string): El {
    const place = this.places.get(id);
    if (place === undefined) {
      throw new DiagramCodeError(
        `Nothing on the board has the id ${quoteId(id)}. Call view to see them.`,
      );
    }
    return this.elements[place];
  }

  find(id: string): El | undefined {
    return this.has(id) ? this.get(id) : undefined;
  }

  add(...added: El[]): void {
    for (const el of added) {
      this.added.add(String(el.id));
      this.places.set(String(el.id), this.elements.length);
      this.elements.push(el);
    }
  }

  update(id: string, patch: El): El {
    this.get(id);
    return this.change(this.places.get(id)!, patch);
  }

  private change(place: number, patch: El): El {
    const el = this.elements[place];
    const id = String(el.id);
    if (!this.added.has(id)) {
      const before = this.patches.get(id);
      const from = before?.from ?? versionOf(el);
      this.patches.set(id, { from, patch: { ...before?.patch, ...patch } });
    }
    return (this.elements[place] = {
      ...el,
      ...patch,
      version: versionOf(el) + 1,
      versionNonce: Math.floor(Math.random() * 2 ** 31),
      updated: Date.now(),
    });
  }

  remove(ids: ReadonlySet<string>): void {
    for (const id of ids) {
      this.removed.add(id);
      this.patches.delete(id);
    }
    this.elements = this.elements.filter((el) => !ids.has(String(el.id)));
    this.index();
    for (const [place, el] of this.elements.entries()) {
      const refs = refsOf(el);
      const kept = refs.filter((ref) => !ids.has(String(ref.id)));
      const patch: El = {};
      if (kept.length < refs.length) patch.boundElements = kept;
      if (ids.has(String(el.frameId))) patch.frameId = null;
      if (Object.keys(patch).length > 0) this.change(place, patch);
    }
  }

  textIn(id: string): El | undefined {
    return this.elements.find((el) => el.type === "text" && el.containerId === id);
  }

  partsOf(id: string): El[] {
    return PARTS.map((part) => this.find(`${id}${part}`)).filter((el) => el !== undefined);
  }

  /** The multiplicities at the ends of an arrow. They are found once, before anything moves. */
  terminalsOf(arrowId: string): Terminals {
    this.terminals ??= findTerminals(this);
    const { start, end } = this.terminals.get(arrowId) ?? { start: [], end: [] };
    const isThere = (id: string) => this.has(id);
    return { start: start.filter(isThere), end: end.filter(isThere) };
  }

  /** An id for the text of an element. The usual one can be taken by a text that lost its shape. */
  labelIdFor(id: string): string {
    return this.freeId(`${id}:label`);
  }

  freeId(wanted: string): string {
    let id = wanted;
    for (let n = 2; this.has(id); n++) id = `${wanted}~${n}`;
    return id;
  }

  /** The Mermaid converter draws the title of a group as a box of its own. */
  titleOf(id: string): El | undefined {
    return this.find(`${id}__title`);
  }

  /** What is drawn inside a box, except its own parts and text. */
  inside(el: El): El[] {
    const box = boxOf(el);
    const own = new Set([el.id, ...PARTS.map((part) => `${el.id}${part}`)]);
    return this.elements.filter((other) => {
      return !own.has(other.id) && !own.has(other.containerId) && holds(box, boxOf(other));
    });
  }

  holdsShapes(el: El): boolean {
    return this.inside(el).some((other) => isShape(other) && smaller(boxOf(other), boxOf(el)));
  }

  /** The boxes around another, the closest first. */
  around(el: El): El[] {
    const box = boxOf(el);
    return this.elements
      .filter((other) => isShape(other) && smaller(box, boxOf(other)) && holds(boxOf(other), box))
      .sort((a, b) => area(boxOf(a)) - area(boxOf(b)));
  }

  private index(): void {
    this.places = new Map(
      this.elements.flatMap((el, i) => (typeof el.id === "string" ? [[el.id, i]] : [])),
    );
  }
}

function versionOf(el: El): number {
  return typeof el.version === "number" ? el.version : 0;
}

function isTooFar(el: El): boolean {
  const isFar = (value: unknown) => typeof value === "number" && Math.abs(value) > MAX_COORDINATE;
  if ([el.x, el.y, el.width, el.height, el.fontSize].some(isFar)) return true;
  return isLinear(el) && Array.isArray(el.points) && el.points.flat().some(isFar);
}

function countPoints(el: El): number {
  return Array.isArray(el.points) ? el.points.length : 0;
}

export function refsOf(el: El): El[] {
  return Array.isArray(el.boundElements) ? (el.boundElements as El[]).filter(Boolean) : [];
}

export function endsOf(el: El): unknown[] {
  return [el.startBinding, el.endBinding].map((binding) => (binding as El | null)?.elementId);
}

function area({ width, height }: Box): number {
  return width * height;
}

function smaller(a: Box, b: Box): boolean {
  return area(a) < area(b);
}
