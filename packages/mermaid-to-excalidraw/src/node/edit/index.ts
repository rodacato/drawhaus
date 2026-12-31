import {
  converterId,
  expandLabels,
  areOfOtherImports,
  MAX_ELEMENTS,
  shownId,
} from "@drawhaus/helpers";
import { DiagramCodeError } from "../convert.js";
import { colorOf, type NodeKind } from "../kinds.js";
import { drawNote, noteSize, notesAbout, tieOf, type Note } from "../note.js";
import { drawWithPart, partFrom, readPart, sizeWithPart, type PartInput } from "../part.js";
import { headerOf } from "./header.js";
import {
  Board,
  endsOf,
  isFrame,
  isLinear,
  isLooseText,
  isShape,
  quoteId,
  refsOf,
  type BoardDelta,
} from "./board.js";
import {
  borderPoint,
  boxOf,
  centerOf,
  crosses,
  holds,
  middleOf,
  num,
  pointsOf,
  type Box,
  type El,
  type Point,
  meets,
  distance,
} from "./geometry.js";
import {
  chainOf,
  flowOf,
  growGroups,
  placeNear,
  type Anchor,
  type Flow,
  isInMiddle,
  segmentsOf,
  type Crossings,
} from "./placement.js";
import { participantOf, renameParticipant, resolveId } from "./participants.js";
import { Plan, type Link } from "./plan.js";
import { pathOf, setBox } from "./resize.js";
import { route } from "./route.js";
import { FONT_SIZE, MAX_LINE, sizeFor, widthOf } from "./size.js";
import { isConverted } from "./terminals.js";
import { boxWithPart, partIn, setContent } from "./content.js";
import { setText } from "./text.js";

export interface NewNode extends PartInput {
  id: string;
  label: string;
  kind?: NodeKind;
  /** Id of the box that holds the new node, or the name that `draw` got for the group. */
  group?: string;
}

export interface NewEdge {
  from: string;
  to: string;
  label?: string;
}

export interface BoardChanges {
  remove?: string[];
  change?: ({ id: string; label?: string; kind?: NodeKind } & PartInput)[];
  nodes?: NewNode[];
  edges?: NewEdge[];
  notes?: Note[];
}

export interface EditedBoard {
  elements: unknown[];
  /** What was done, one line each. */
  done: string[];
  /** The same change for a board that is open, where there can be work that is not saved yet. */
  delta: BoardDelta;
}

const MAX_LISTED = 50;
const NUMBER_ID = /^rectangle:\d+(?:~\d+)?$/;

/**
 * Changes only what is asked. Everything else keeps its place, size and style, also what a person
 * drew by hand. Removes first, then changes, and adds last.
 */
export function editElements(elements: readonly unknown[], changes: BoardChanges): EditedBoard {
  const { nodes = [], notes = [] } = changes;
  const board = new Board(elements);
  const newNotes = new Set(notes.map(({ id }) => id));
  const added = new Set([...nodes.map(({ id }) => id), ...newNotes]);
  const resolve = (id: string) => (added.has(id) ? id : resolveId(board, id));
  const remove = (changes.remove ?? []).map((id) => resolveId(board, id));
  const change = (changes.change ?? []).map((one) => ({ ...one, id: resolveId(board, one.id) }));
  const edges = (changes.edges ?? []).map((edge) => {
    return { ...edge, from: resolve(edge.from), to: resolve(edge.to) };
  });
  const { nameOf } = board.seen;
  const done: string[] = [];

  if (remove.length > 0) done.push(...removeAll(board, remove));
  for (const { id, label, kind, ...input } of change) {
    board.checkTime();
    board.get(id);
    const participant = participantOf(board, id);
    for (const shapeId of participant?.figures.map((figure) => figure.shapeId) ?? [id]) {
      if (kind) setKind(board, board.get(shapeId), kind);
    }
    const part = partFrom(input, id);
    if (part && participant) {
      throw new DiagramCodeError(
        `${quoteId(id)} is a participant, which cannot hold a ${part.kind}.`,
      );
    }
    const named = board.get(id);
    const owner = boxWithPart(board, named);
    const own = readPart(named);
    if (part) setContent(board, owner ?? named, label, part);
    else if (label && owner && own) setContent(board, owner, undefined, { ...own, text: label });
    else if (label && owner && !headerOf(board, owner) && !board.holdsShapes(owner))
      setContent(board, owner, label);
    else if (label && participant) renameParticipant(board, participant, label);
    else if (label) setText(board, board.get(id), label);
    const line = `Changed ${nameOf(id)}`;
    if (!done.includes(line)) done.push(line);
  }
  const plan = new Plan(board, nodes.length + notes.length);
  addNodes(board, nodes, edges, plan);
  // A note goes where the arrows leave room, so only the arrows of the notes wait for them.
  const waits = ({ from, to }: NewEdge) => newNotes.has(from) || newNotes.has(to);
  const connected = edges.filter((edge) => !waits(edge)).map((edge) => addEdge(board, edge));
  plan.clear();
  for (const note of notes) addNote(board, { ...note, about: resolve(note.about) }, plan);
  connected.push(...edges.filter(waits).map((edge) => addEdge(board, edge)));
  if (nodes.length > 0) done.push(`Added ${nodes.map(({ id }) => `[${shownId(id)}]`).join(", ")}`);
  if (edges.length > 0)
    done.push(`Connected ${connected.map((id) => `[${shownId(id)}]`).join(", ")}`);

  if (notes.length > 0) {
    done.push(`Added the notes ${notes.map(({ id }) => `[${shownId(id)}]`).join(", ")}`);
  }

  if (board.all().length > MAX_ELEMENTS) {
    throw new DiagramCodeError(`The board would have more than ${MAX_ELEMENTS} elements.`);
  }
  return { elements: [...board.all()], done, delta: board.delta() };
}

function removeAll(board: Board, ids: string[]): string[] {
  const { nameOf, linksOf, looseTextsOf } = board.seen;
  // What an agent wrote about a shape says nothing without it.
  const asked = new Set([...ids, ...notesAbout(board.all(), ids)]);
  const doomed = new Set<string>();
  const attached = new Set<string>();
  const left = new Set<string>();
  for (const id of asked) {
    board.checkTime();
    const el = board.get(id);
    doomed.add(id);
    for (const part of board.partsOf(id)) doomed.add(String(part.id));
    const under = partIn(board, el);
    if (under) doomed.add(String(under.id));
    const participant = participantOf(board, id);
    if (participant) {
      const { figures, lifeline, markIds } = participant;
      const parts = figures.flatMap(({ partIds, textId }) => [...partIds, textId ?? id]);
      for (const part of [...parts, lifeline.id, ...markIds]) doomed.add(part);
    }
    // Text and lines inside a box are part of it. Other shapes are not: they stay.
    if (isShape(el) && !board.holdsShapes(el)) {
      for (const part of board.inside(el)) {
        const isDivider = part.type === "line" && !endsOf(part).some(Boolean);
        if (areOfOtherImports(part.id, id)) continue;
        if (isLooseText(part) || isDivider) doomed.add(String(part.id));
      }
    }
    // The name of a group is a loose text in it. A text beside a shape can be a note of a person.
    for (const textId of isShape(el) ? looseTextsOf(id) : []) {
      if (areOfOtherImports(textId, id)) continue;
      if (holds(boxOf(el), boxOf(board.get(textId)))) doomed.add(textId);
      else left.add(textId);
    }
    // What `view` shows as connected goes too, also when it only is near.
    for (const link of linksOf(id)) if (!areOfOtherImports(link, id)) attached.add(link);
  }
  for (const el of board.all()) {
    if (isLinear(el) && endsOf(el).some((end) => doomed.has(String(end)))) {
      attached.add(String(el.id));
    }
  }
  for (const id of doomed) attached.delete(id);
  for (const id of [...attached, ...asked]) {
    doomed.add(id);
    const el = board.find(id);
    if (!el || !isLinear(el)) continue;
    const { start, end } = board.terminalsOf(id);
    for (const text of [...start, ...end]) doomed.add(text);
    // A text that a person wrote near an arrow can be a note about something else.
    for (const text of looseTextsOf(id)) {
      if (areOfOtherImports(text, id)) continue;
      if (isConverted(board.get(text))) doomed.add(text);
      else left.add(text);
    }
    const number = numberOf(board, el);
    if (number) doomed.add(String(number.id));
  }
  for (const el of board.all()) {
    if (el.type === "text" && doomed.has(String(el.containerId))) doomed.add(String(el.id));
  }
  board.remove(doomed);

  const listed = [...attached].slice(0, MAX_LISTED);
  const more = attached.size - listed.length;
  return [
    ...[...asked].map((id) => `Removed ${nameOf(id)}`),
    ...listed.map((id) => `Removed ${nameOf(id)}, because it was attached`),
    ...[...left]
      .filter((id) => !doomed.has(id))
      .slice(0, MAX_LISTED)
      .map((id) => `Left ${nameOf(id)} [${shownId(id)}], because it was only near`),
    ...(more > 0 ? [`Removed ${more} more that were attached`] : []),
  ];
}

/** The number of a message in a sequence diagram is a box over the place where it starts. */
function numberOf(board: Board, arrow: El): El | undefined {
  if (board.seen.participants.length === 0) return undefined;
  if (arrow.type !== "arrow" || endsOf(arrow).some(Boolean)) return undefined;
  const [[dx, dy]] = pointsOf(arrow);
  const start = { x: num(arrow.x) + dx, y: num(arrow.y) + dy, width: 0, height: 0 };
  return board.all().find((el) => {
    const isNumber = NUMBER_ID.test(converterId(el.id)) && !areOfOtherImports(el.id, arrow.id);
    return isNumber && holds(boxOf(el), start);
  });
}

function setKind(board: Board, el: El, kind: NodeKind): void {
  if (!isShape(el))
    throw new DiagramCodeError(`${quoteId(el.id)} is not a shape, so it has no kind.`);
  if ((kind === "decision") !== (el.type === "diamond")) {
    throw new DiagramCodeError(
      `${quoteId(el.id)} cannot change its shape. Remove it and add another to go from or to a decision.`,
    );
  }
  board.update(String(el.id), {
    backgroundColor: colorOf(kind),
    fillStyle: "solid",
    ...(kind === "person" && { roundness: { type: 3 } }),
    customData: { ...(isPlainObject(el.customData) && el.customData), kind },
  });
}

/** Spreading a text gives one field for each of its characters. */
function isPlainObject(value: unknown): value is El {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addNodes(board: Board, nodes: NewNode[], edges: NewEdge[], plan: Plan): void {
  const waiting = new Map<string, NewNode>();
  for (const node of nodes) {
    if (board.has(node.id) || waiting.has(node.id)) {
      throw new DiagramCodeError(
        `${quoteId(node.id)} is already on the board. Use change, or another id.`,
      );
    }
    waiting.set(node.id, node);
  }
  const flow = flowOf(board);
  // The arrows are drawn when every shape has its place. Until then the plan knows where they go.
  const planned = new Set<NewEdge>();
  const planEdges = () => {
    for (const edge of edges) if (!planned.has(edge) && plan.add(edge)) planned.add(edge);
  };
  planEdges();

  // The ones that connect to something already placed go first, so each can go beside it.
  while (waiting.size > 0) {
    let next: { node: NewNode; anchor?: Anchor } | undefined;
    for (const node of waiting.values()) {
      const anchor = anchorOf(board, node.id, edges);
      if (anchor) {
        next = { node, anchor };
        break;
      }
    }
    next ??= { node: [...waiting.values()][0] };
    const { id } = next.node;
    const links = edges.flatMap(({ from, to, label }) =>
      from === id ? [{ id: to, label }] : to === id ? [{ id: from, label }] : [],
    );
    addNode(board, next.node, flow, links, plan, next.anchor);
    waiting.delete(id);
    planEdges();
  }
}

function anchorOf(board: Board, id: string, edges: NewEdge[]): Anchor | undefined {
  for (const { from, to, label } of edges) {
    const other = from === id ? to : to === id ? from : undefined;
    if (other === undefined || other === id || !board.has(other)) continue;
    const labelWidth = label ? Math.min(widthOf(label, FONT_SIZE), MAX_LINE) : 0;
    return { el: board.get(other), forward: to === id, labelWidth };
  }
  return undefined;
}

function addNode(
  board: Board,
  node: NewNode,
  flow: Flow,
  links: Link[],
  plan: Plan,
  anchor?: Anchor,
): void {
  const group = node.group === undefined ? undefined : findGroup(board, node.group);
  if (group && !isShape(group)) {
    throw new DiagramCodeError(`${quoteId(node.group)} is not a box, so nothing can go in it.`);
  }
  if (group && partIn(board, group)) {
    throw new DiagramCodeError(
      `${quoteId(node.group)} has a detail or a code, so it cannot hold other shapes.`,
    );
  }
  if (group) titleOnTop(board, group);
  const type = node.kind === "decision" ? "diamond" : "rectangle";
  const part = partFrom(node, node.id);
  if (part && type === "diamond") {
    throw new DiagramCodeError(
      `${quoteId(node.id)} is a decision, which cannot hold a ${part.kind}.`,
    );
  }
  const size = part ? sizeWithPart(node.label, part) : sizeFor(node.label, type);
  const crossings = plan.crossingsOf(node.id, links, group);
  const box = placeNear(board, size, flow, anchor, group, crossings);
  if (group) growGroups(board, chainOf(board, group), box);

  const shape = {
    id: node.id,
    type,
    ...box,
    strokeWidth: 2,
    backgroundColor: colorOf(node.kind),
    fillStyle: "solid",
    groupIds: [],
    frameId: frameOf(group),
    ...(node.kind === "person" && { roundness: { type: 3 } }),
    ...(node.kind && { customData: { kind: node.kind } }),
  };
  const labelId = board.labelIdFor(node.id);
  if (part) {
    const partId = board.freeId(`${node.id}:${part.kind}`);
    const drawn = drawWithPart(shape, { text: node.label }, part, {
      label: labelId,
      part: partId,
    });
    board.add(drawn.box, drawn.title, drawn.under);
    return;
  }
  const labeled = { ...shape, label: { text: node.label } };
  board.add(...(expandLabels([labeled], () => labelId) as El[]));
}

/** Beside its shape and out of the way of the arrows, which follow the direction of the board. */
function addNote(board: Board, { id, about, text }: Note, plan: Plan): void {
  if (board.has(id)) {
    throw new DiagramCodeError(
      `${quoteId(id)} is already on the board. Use change, or another id.`,
    );
  }
  const shape = board.get(about);
  if (!isShape(shape)) {
    throw new DiagramCodeError(`${quoteId(about)} is not a shape, so a note cannot be about it.`);
  }
  const across: Flow = flowOf(board) === "LR" ? "TB" : "LR";
  const anchor = { el: shape, forward: true, labelWidth: 0 };
  const [group] = board.around(shape);
  const place = (inside?: El) =>
    placeNear(
      board,
      noteSize(text),
      across,
      anchor,
      inside,
      plan.crossingsOf(id, [{ id: about }], inside),
    );
  let box: Box;
  let holder: El | undefined = group;
  try {
    box = place(group);
  } catch (error) {
    // Out of a group that is full, the note still has its line.
    if (!group || !(error instanceof DiagramCodeError)) throw error;
    board.checkTime();
    box = place();
    holder = undefined;
  }
  if (holder) {
    titleOnTop(board, holder);
    growGroups(board, chainOf(board, holder), box);
  }
  board.add(...drawNote({ id, ...box, frameId: frameOf(holder) }, text, board.labelIdFor(id)));
  board.update(addEdge(board, { from: id, to: about }), tieOf(id));
}

/** The frame that cuts what is in this group. A shape outside of its frame is not shown. */
function frameOf(group: El | undefined): unknown {
  if (!group) return null;
  return isFrame(group) ? group.id : (group.frameId ?? null);
}

/** The text of a box that will hold shapes leaves them the middle. */
function titleOnTop(board: Board, group: El): void {
  const text = board.textIn(String(group.id));
  if (!text || !isInMiddle(text)) return;
  board.update(String(text.id), { verticalAlign: "top" });
  setBox(board, String(group.id), boxOf(group));
}

function findGroup(board: Board, name: string): El {
  return board.find(name) ?? board.find(`group:${name}`) ?? board.get(name);
}

function addEdge(board: Board, { from, to, label }: NewEdge): string {
  board.checkTime();
  const [source, target] = [from, to].map((id) => {
    const el = board.get(id);
    if (isShape(el) || isLooseText(el)) return el;
    throw new DiagramCodeError(`${quoteId(id)} is not a shape, so an arrow cannot connect it.`);
  });
  if (from === to)
    throw new DiagramCodeError(`An arrow cannot go from ${quoteId(from)} to itself.`);

  let id = `${from}->${to}`;
  for (let n = 2; board.has(id); n++) id = `${from}->${to}~${n}`;
  const path = route(board, source, target);
  const arrow = {
    id,
    type: "arrow",
    ...pathOf(path),
    strokeWidth: 2,
    roundness: { type: 2 },
    groupIds: [],
    startArrowhead: null,
    endArrowhead: "arrow",
    startBinding: { elementId: from, focus: 0, gap: 1 },
    endBinding: { elementId: to, focus: 0, gap: 1 },
    ...(label && { label: { text: label } }),
  };
  board.add(...(expandLabels([arrow], () => board.labelIdFor(id)) as El[]));
  for (const end of [from, to]) {
    board.update(end, { boundElements: [...refsOf(board.get(end)), { type: "arrow", id }] });
  }
  return id;
}

/** A straight arrow, or one with a bend when something is in the way. */
