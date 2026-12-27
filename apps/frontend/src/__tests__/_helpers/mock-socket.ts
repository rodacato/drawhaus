import { vi } from "vitest";

type Handler = (...args: unknown[]) => void;

export interface MockSocketManager {
  on: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  handlers: Map<string, Set<Handler>>;
}

export interface PendingAck {
  respond: Handler;
  timer: ReturnType<typeof setTimeout>;
}

export interface MockSocket {
  id: string;
  connected: boolean;
  active: boolean;
  emit: ReturnType<typeof vi.fn>;
  volatile: { emit: ReturnType<typeof vi.fn> };
  on: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  timeout: ReturnType<typeof vi.fn>;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  io: MockSocketManager;
  handlers: Map<string, Set<Handler>>;
  pendingAcks: Map<string, PendingAck>;
}

export function createMockSocket(overrides: { id?: string; connected?: boolean } = {}): MockSocket {
  const handlers = new Map<string, Set<Handler>>();
  const managerHandlers = new Map<string, Set<Handler>>();

  const on = vi.fn((event: string, fn: Handler) => {
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event)!.add(fn);
  });

  const off = vi.fn((event: string, fn?: Handler) => {
    if (!fn) {
      handlers.delete(event);
      return;
    }
    handlers.get(event)?.delete(fn);
  });

  const managerOn = vi.fn((event: string, fn: Handler) => {
    if (!managerHandlers.has(event)) managerHandlers.set(event, new Set());
    managerHandlers.get(event)!.add(fn);
  });

  const managerOff = vi.fn((event: string, fn?: Handler) => {
    if (!fn) {
      managerHandlers.delete(event);
      return;
    }
    managerHandlers.get(event)?.delete(fn);
  });

  const pendingAcks = new Map<string, PendingAck>();
  let ackTimeoutMs: number | null = null;

  // Mirrors socket.io-client: `timeout(ms).emit(event, payload, cb)` fails cb when nothing answers.
  const emit = vi.fn((event: string, ...args: unknown[]) => {
    const ms = ackTimeoutMs;
    ackTimeoutMs = null;
    const respond = args.at(-1);
    if (ms === null || typeof respond !== "function") return;
    const timer = setTimeout(() => {
      pendingAcks.delete(event);
      (respond as Handler)(new Error("operation has timed out"));
    }, ms);
    pendingAcks.set(event, { respond: respond as Handler, timer });
  });

  const socket: MockSocket = {
    id: overrides.id ?? "socket-self",
    connected: overrides.connected ?? true,
    active: true,
    emit,
    volatile: { emit: vi.fn() },
    on,
    off,
    timeout: vi.fn((ms: number) => {
      ackTimeoutMs = ms;
      return socket;
    }),
    connect: vi.fn(() => socket),
    disconnect: vi.fn(() => socket),
    io: { on: managerOn, off: managerOff, handlers: managerHandlers },
    handlers,
    pendingAcks,
  };
  return socket;
}

/** Answer the ack callback the last `emit` of `event` carried, as the server would. */
export function answerAck(socket: MockSocket, event: string, response: unknown): void {
  const pending = socket.pendingAcks.get(event);
  if (!pending) throw new Error(`No pending ack for ${event}`);
  clearTimeout(pending.timer);
  socket.pendingAcks.delete(event);
  pending.respond(null, response);
}

/** Invoke every registered handler for an event with the given args. */
export function triggerSocketEvent(socket: MockSocket, event: string, ...args: unknown[]): void {
  const fns = socket.handlers.get(event);
  if (!fns) return;
  for (const fn of fns) fn(...args);
}

/** Invoke handlers attached to socket.io (manager events: reconnect, reconnect_attempt, ...) */
export function triggerManagerEvent(socket: MockSocket, event: string, ...args: unknown[]): void {
  const fns = socket.io.handlers.get(event);
  if (!fns) return;
  for (const fn of fns) fn(...args);
}

/** Replay a successful reconnection in socket.io-client's order: manager "reconnect", then socket "connect". */
export function simulateReconnect(socket: MockSocket): void {
  socket.connected = true;
  triggerManagerEvent(socket, "reconnect", 1);
  triggerSocketEvent(socket, "connect");
}

/** Create a mutable socketRef containing the given socket — convenience for hook params. */
export function makeSocketRef(socket: MockSocket | null): React.MutableRefObject<unknown> {
  return { current: socket } as React.MutableRefObject<unknown>;
}

/** Create a generic mutable ref for hook params. */
export function makeRef<T>(value: T): React.MutableRefObject<T> {
  return { current: value };
}

/** Minimal stub of the Excalidraw API surface used by collaboration hooks. */
export function createExcalidrawApiStub(
  overrides: Partial<{
    elements: unknown[];
    appState: Record<string, unknown>;
    files: Record<string, unknown>;
  }> = {},
) {
  const state = {
    elements: overrides.elements ?? [],
    appState: overrides.appState ?? { scrollX: 0, scrollY: 0, zoom: { value: 1 } },
    files: overrides.files ?? {},
  };
  return {
    updateScene: vi.fn(
      (scene: {
        elements?: unknown[];
        appState?: Record<string, unknown>;
        captureUpdate?: string;
      }) => {
        if (scene.elements) state.elements = scene.elements;
        if (scene.appState) state.appState = { ...state.appState, ...scene.appState };
      },
    ),
    updateCollaboratorPointer: vi.fn(),
    onScrollChange: vi.fn((_: (x: number, y: number, zoom: { value: number }) => void) => vi.fn()),
    getSceneElements: vi.fn(() =>
      (state.elements as { isDeleted?: boolean }[]).filter((e) => !e.isDeleted),
    ),
    getSceneElementsIncludingDeleted: vi.fn(() => state.elements as readonly unknown[]),
    getAppState: vi.fn(() => state.appState),
    getFiles: vi.fn(() => state.files),
    addFiles: vi.fn((files: { id: string }[]) => {
      for (const file of files) state.files = { ...state.files, [file.id]: file };
    }),
    _state: state,
  };
}
