import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Socket } from "socket.io-client";
import {
  jsonSafe,
  getAdaptiveThrottleMs,
  VIEWPORT_THROTTLE_MS,
  SAVE_DEBOUNCE_MS,
  SAVE_MAX_WAIT_MS,
  SAVE_ACK_TIMEOUT_MS,
} from "@/lib/collaboration";
import type { SaveState } from "@/lib/types";
import { applyRemoteScene, exportThumbnail, sceneOf, type ExcalidrawApi } from "@/lib/excalidraw";
import type { BoardFiles } from "@/lib/board-files";
import type { Kept, UnsavedCopy } from "@/lib/unsaved-copy";
import { fitsRequest, fitsSocket, withLightDeletions } from "@/lib/payload-size";
import type { SceneSync } from "@/lib/scene-sync";
import { deriveSaveLabel, deriveSaveColor, withUploads } from "@/lib/save-state";
import { diagramsApi } from "@/api/diagrams";

type LatestScene = { elements: readonly unknown[]; appState: Record<string, unknown> };

type SaveAck = { ok: boolean; reason?: string };

const isTooLargeError = (error: unknown) =>
  (error as { response?: { status?: number } }).response?.status === 413;

/** What a scene keeps of the editor's state, without what belongs to a device or a person. */
function savedPartOf(appState: Record<string, unknown>): Record<string, unknown> {
  const {
    collaborators: _1,
    viewBackgroundColor: _2,
    gridModeEnabled: _3,
    gridSize: _4,
    objectsSnapModeEnabled: _5,
    // These follow the device, and the scene is shared: a phone would hand its lasso to everyone.
    preferredSelectionTool: _6,
    inputDevice: _7,
    minimapEnabled: _8,
    ...saved
  } = appState;
  return jsonSafe(saved);
}

type SavePayload = Parameters<typeof diagramsApi.saveScene>[1];

/** How a save can go, first whole and then with light deletions. Null when it is too large. */
function planSave(
  whole: SavePayload,
  { roomId, viaSocket, isGuest }: { roomId: string; viaSocket: boolean; isGuest: boolean },
): { way: "socket" | "request"; payload: SavePayload } | null {
  const wayFor = (payload: SavePayload) => {
    if (viaSocket && fitsSocket("save-scene", { roomId, ...payload })) return "socket";
    return !isGuest && fitsRequest(payload) ? "request" : null;
  };
  for (const elements of [whole.elements, null]) {
    const payload = { ...whole, elements: elements ?? withLightDeletions(whole.elements) };
    const way = wayFor(payload);
    if (way) return { way, payload };
  }
  return null;
}

const viewKey = ({ scrollX, scrollY, zoom }: Record<string, unknown>) =>
  JSON.stringify([scrollX, scrollY, zoom]);

export interface UseSaveManagerParams {
  socketRef: React.MutableRefObject<Socket | null>;
  socketGeneration: number;
  diagramId: string;
  activeSceneIdRef: React.MutableRefObject<string | null>;
  excalidrawApiRef: React.MutableRefObject<ExcalidrawApi | null>;
  sync: SceneSync;
  followingUserIdRef: React.MutableRefObject<string | null>;
  followedViewportRef: React.MutableRefObject<{
    scrollX: number;
    scrollY: number;
    zoom: number;
  } | null>;
  canEdit: boolean;
  boardFiles: BoardFiles;
  /** Without an account there is no REST save: their edits wait for the socket. */
  isGuest: boolean;
  isLive: () => boolean;
  /** The server gets nothing more from this page: what is unsaved only goes to the copy. */
  stopped: boolean;
  isStopped: () => boolean;
  /** The person logged out in another tab, so nothing may be kept in this browser. */
  onSignedOut: () => void;
  /** Whose page it is, for the server to compare. Null for a guest. */
  ownerId: string | null;
  copy: UnsavedCopy | null;
  /** The browser has no room for the copy, and the save failed too. */
  onCopyRefused?: () => void;
  onTooLarge?: (kept: boolean) => void;
  holdOpen: (work: Promise<unknown>) => void;
}

export interface UseSaveManagerReturn {
  saveState: SaveState;
  saveLabel: string;
  saveColor: string;
  lastSavedAt: string | null;
  onChange: (elements: readonly unknown[], appState: Record<string, unknown>) => void;
  flushSave: () => Promise<boolean>;
  /** The canvas shows what the server just sent, with what is unsaved on top. */
  onServerScene: (server: readonly unknown[]) => void;
  cancelPendingTimers: () => void;
}

export function useSaveManager({
  socketRef,
  socketGeneration,
  diagramId,
  activeSceneIdRef,
  excalidrawApiRef,
  sync,
  followingUserIdRef,
  followedViewportRef,
  canEdit,
  boardFiles,
  isGuest,
  isLive,
  stopped,
  isStopped,
  onSignedOut,
  ownerId,
  copy,
  onCopyRefused,
  onTooLarge,
  holdOpen,
}: UseSaveManagerParams): UseSaveManagerReturn {
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const throttleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEmitTime = useRef(0);
  const viewportTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestView = useRef<Record<string, unknown>>({});
  const lastSavedAt = useRef<string | null>(null);
  const saveSequence = useRef(0);
  const retryArmed = useRef(true);
  const waitingSince = useRef<number | null>(null);
  const saidNoRoom = useRef(false);
  const copyRefusedRef = useRef(onCopyRefused);
  copyRefusedRef.current = onCopyRefused;
  const tooLarge = useRef(false);
  const onTooLargeRef = useRef(onTooLarge);
  onTooLargeRef.current = onTooLarge;
  /** A change was too large for one message: the next save that can go tells the room all of it. */
  const roomIsBehind = useRef(false);
  const wasEditor = useRef(false);
  if (canEdit) wasEditor.current = true;
  const scheduleSaveRef = useRef<() => void>(() => {});
  // The elements array Excalidraw last handed to onChange; its elements are the live ones.
  const latestRef = useRef<LatestScene | null>(null);

  /** Edits that no save has taken yet. The newest ones may still wait for their broadcast. */
  const hasPending = useCallback(() => sync.hasUnsaved() || throttleTimer.current !== null, [sync]);

  /* ─── thumbnail generation ─── */
  const generateThumbnail = useCallback(async (): Promise<void> => {
    const apiRef = excalidrawApiRef.current;
    if (!apiRef) return;
    try {
      const scene = sceneOf(apiRef);
      if (scene.elements.length === 0) return;
      const dataUrl = await exportThumbnail(scene);
      await diagramsApi.updateThumbnail(diagramId, dataUrl, ownerId);
    } catch {
      /* thumbnail is best-effort */
    }
  }, [diagramId, excalidrawApiRef, ownerId]);

  const waitingState = useCallback(
    () => (tooLarge.current ? ("too-large" as const) : ("pending" as const)),
    [],
  );

  /** What a guest has not saved is not kept anywhere, and the page asks before it closes. */
  const keepCopy = useCallback(
    (elements: readonly unknown[]): Kept => {
      if (!copy) return "no-room";
      const files = excalidrawApiRef.current?.getFiles() ?? {};
      const kept = copy.keep(
        jsonSafe(sync.localEdits(elements)),
        boardFiles.notSent(elements, files),
      );
      if (kept === "signed-out") onSignedOut();
      return kept;
    },
    [sync, copy, boardFiles, excalidrawApiRef, onSignedOut],
  );
  const sayNoRoom = useCallback(() => {
    if (saidNoRoom.current || !copy) return;
    saidNoRoom.current = true;
    copyRefusedRef.current?.();
  }, [copy]);
  const refuseTooLarge = useCallback((kept: Kept) => {
    setSaveState("too-large");
    if (tooLarge.current) return;
    tooLarge.current = true;
    onTooLargeRef.current?.(kept === "kept" || kept === "without-images");
  }, []);

  /** Whether the server confirmed it. */
  const saveOverSocket = useCallback(
    (payload: SavePayload): Promise<boolean> => {
      const socket = socketRef.current;
      if (roomIsBehind.current) {
        const { sceneId, revision, elements } = payload;
        // Smaller than the save, so it fits too.
        socket?.emit("scene-update", { roomId: diagramId, sceneId, revision, elements });
        roomIsBehind.current = false;
      }
      return new Promise((resolve) => {
        socket
          ?.timeout(SAVE_ACK_TIMEOUT_MS)
          .emit(
            "save-scene",
            { roomId: diagramId, ...payload },
            (timedOut: unknown, response?: SaveAck) => resolve(!timedOut && response?.ok === true),
          );
      });
    },
    [diagramId, socketRef],
  );

  /* ─── persist scene ─── */
  const persistScene = useCallback(
    async (
      elements: unknown[],
      appState: Record<string, unknown>,
      forSceneId: string | null,
      { leaving = false } = {},
    ): Promise<boolean> => {
      if (forSceneId && forSceneId !== activeSceneIdRef.current) return false;
      const live = isLive();
      if (isGuest && !live) {
        setSaveState("pending");
        return false;
      }
      // The editor changes its elements in place, also while this save is on its way.
      const safeElements = jsonSafe(elements);
      const kept = keepCopy(safeElements);
      if (isStopped()) {
        setSaveState("error");
        if (kept === "no-room") sayNoRoom();
        return false;
      }
      const payload = {
        sceneId: activeSceneIdRef.current,
        elements: safeElements,
        appState: savedPartOf(appState),
        revision: sync.revision,
      };
      // Leaving closes the socket, so whoever has an account does not depend on it.
      const viaSocket = live && (isGuest || !leaving);
      const plan = planSave(payload, { roomId: diagramId, viaSocket, isGuest });
      if (!plan) {
        refuseTooLarge(kept);
        return false;
      }
      tooLarge.current = false;
      const mark = sync.markSaved();
      // Two saves can be in flight; only the newest owns the badge.
      const seq = (saveSequence.current += 1);
      const isLatest = () => seq === saveSequence.current;
      const succeeded = (): void => {
        retryArmed.current = true;
        sync.settle(mark);
        copy?.forget(safeElements);
        if (!isLatest()) return;
        lastSavedAt.current = new Date().toLocaleTimeString();
        setSaveState(hasPending() ? waitingState() : "saved");
      };
      const failed = (): void => {
        if (!isLatest() || !sync.isCurrent(mark)) {
          sync.settle(mark);
          if (isLatest()) setSaveState(hasPending() ? waitingState() : "saved");
          return;
        }
        sync.restoreUnsaved(mark);
        setSaveState("error");
        if (kept === "no-room") sayNoRoom();
        // One attempt only, so a refusal the server will never accept cannot spin.
        if (retryArmed.current) {
          retryArmed.current = false;
          scheduleSaveRef.current();
        }
      };
      setSaveState("saving");
      try {
        if (plan.way === "socket") {
          const acknowledged = saveOverSocket(plan.payload);
          generateThumbnail();
          if (!(await acknowledged)) {
            failed();
            return false;
          }
          succeeded();
          return true;
        }
        await diagramsApi.saveScene(diagramId, plan.payload, ownerId);
        // The server tells the room about this one, whole.
        roomIsBehind.current = false;
        generateThumbnail();
        succeeded();
        return true;
      } catch (error) {
        if (isTooLargeError(error)) {
          sync.restoreUnsaved(mark);
          refuseTooLarge(kept);
          return false;
        }
        failed();
        return false;
      }
    },
    [
      diagramId,
      copy,
      keepCopy,
      sayNoRoom,
      refuseTooLarge,
      waitingState,
      isStopped,
      ownerId,
      generateThumbnail,
      activeSceneIdRef,
      saveOverSocket,
      sync,
      hasPending,
      isGuest,
      isLive,
    ],
  );

  /* ─── listen for scene-saved from server ─── */
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const handler = () => {
      // It does not say which save it confirms; while one is on its way, its ack does.
      if (hasPending() || sync.isSaving()) return;
      lastSavedAt.current = new Date().toLocaleTimeString();
      setSaveState("saved");
    };
    socket.on("scene-saved", handler);
    return () => {
      socket.off("scene-saved", handler);
    };
  }, [socketGeneration, socketRef, hasPending, sync]);

  /* ─── a scene from the server says what is safe, also when the answer to a save was lost ─── */
  const onServerScene = useCallback(
    (server: readonly unknown[]) => {
      copy?.forget(server);
      const canvas = excalidrawApiRef.current?.getSceneElementsIncludingDeleted() ?? [];
      if (isStopped() || hasPending() || sync.hasChanges(canvas)) return;
      setSaveState((state) => {
        if (state === "idle") return state;
        lastSavedAt.current = new Date().toLocaleTimeString();
        return "saved";
      });
    },
    [copy, excalidrawApiRef, isStopped, hasPending, sync],
  );

  /* ─── send the room what changed here since the last broadcast ─── */
  const broadcast = useCallback(() => {
    const scene = latestRef.current;
    if (!scene) return;
    const sharedBefore = sync.sharedCount;
    const { changed, removedIds } = sync.takeChanges(scene.elements);
    if (changed.length === 0 && removedIds.length === 0) return;
    lastEmitTime.current = Date.now();
    // The room hears of these when they are saved, or when this board is back in it.
    if (!isLive() || roomIsBehind.current) return;
    const target = {
      roomId: diagramId,
      sceneId: activeSceneIdRef.current,
      revision: sync.revision,
    };
    // If delta covers >50% of the scene, send full state as fallback
    const isLargePart = removedIds.length > Math.max(sharedBefore, 1) * 0.5;
    const [event, message] = isLargePart
      ? ["scene-update", { ...target, elements: jsonSafe([...scene.elements]) }]
      : ["scene-delta", { ...target, changed: jsonSafe(changed), removedIds }];
    roomIsBehind.current = !fitsSocket(event, message);
    if (!roomIsBehind.current) socketRef.current?.emit(event, message);
  }, [diagramId, activeSceneIdRef, socketRef, sync, isLive]);

  const flushBroadcast = useCallback(() => {
    if (throttleTimer.current) {
      clearTimeout(throttleTimer.current);
      throttleTimer.current = null;
    }
    broadcast();
  }, [broadcast]);

  const throttledBroadcast = useCallback(() => {
    const throttleMs = getAdaptiveThrottleMs(latestRef.current?.elements.length ?? 0);
    const elapsed = Date.now() - lastEmitTime.current;
    if (elapsed >= throttleMs) {
      broadcast();
    } else if (!throttleTimer.current) {
      throttleTimer.current = setTimeout(() => {
        throttleTimer.current = null;
        broadcast();
      }, throttleMs - elapsed);
    }
  }, [broadcast]);

  const scheduleSave = useCallback(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    const capturedSceneId = activeSceneIdRef.current;
    waitingSince.current ??= Date.now();
    const longest = waitingSince.current + SAVE_MAX_WAIT_MS - Date.now();
    debounceTimer.current = setTimeout(
      () => {
        debounceTimer.current = null;
        waitingSince.current = null;
        flushBroadcast();
        const scene = latestRef.current;
        if (!scene || !sync.hasUnsaved()) return;
        persistScene([...scene.elements], scene.appState, capturedSceneId);
      },
      Math.min(SAVE_DEBOUNCE_MS, longest),
    );
  }, [flushBroadcast, persistScene, activeSceneIdRef, sync]);
  scheduleSaveRef.current = scheduleSave;

  /* ─── while following, hold the viewport on the followed user's ─── */
  const snapToFollowedViewport = useCallback(
    (appState: Record<string, unknown>) => {
      const fv = followedViewportRef.current;
      const api = excalidrawApiRef.current;
      if (!fv || !api) return;
      const zoom = (appState.zoom as { value: number })?.value ?? 1;
      if (appState.scrollX === fv.scrollX && appState.scrollY === fv.scrollY && zoom === fv.zoom) {
        return;
      }
      applyRemoteScene(api, {
        appState: { scrollX: fv.scrollX, scrollY: fv.scrollY, zoom: { value: fv.zoom } },
      });
    },
    [excalidrawApiRef, followedViewportRef],
  );

  const sendViewport = useCallback((): string => {
    const { scrollX, scrollY, zoom } = latestView.current;
    const view = { scrollX, scrollY, zoom: (zoom as { value: number })?.value ?? 1 };
    socketRef.current?.emit("viewport-update", { roomId: diagramId, ...view });
    return viewKey(latestView.current);
  }, [diagramId, socketRef]);

  /** At once, then one at a time, and always the last one: a follower stops where it stops. */
  const emitViewport = useCallback(
    (appState: Record<string, unknown>) => {
      latestView.current = appState;
      const send = () => {
        const sent = sendViewport();
        viewportTimer.current = setTimeout(() => {
          viewportTimer.current = null;
          if (isLive() && viewKey(latestView.current) !== sent) send();
        }, VIEWPORT_THROTTLE_MS);
      };
      if (isLive() && !viewportTimer.current) send();
    },
    [sendViewport, isLive],
  );
  useEffect(
    () => () => {
      if (viewportTimer.current) clearTimeout(viewportTimer.current);
      viewportTimer.current = null;
    },
    [],
  );

  /* ─── onChange handler ─── */
  const onChange = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>) => {
      latestRef.current = { elements, appState };
      const files = excalidrawApiRef.current?.getFiles();
      if (canEdit && files) boardFiles.save(elements, files);
      if (followingUserIdRef.current) {
        snapToFollowedViewport(appState);
        return; // Skip editing while following
      }
      emitViewport(appState);
      if (!canEdit || !sync.hasChanges(elements)) return;
      retryArmed.current = true;
      setSaveState("pending");
      throttledBroadcast();
      scheduleSave();
    },
    [
      canEdit,
      snapToFollowedViewport,
      emitViewport,
      throttledBroadcast,
      scheduleSave,
      followingUserIdRef,
      sync,
      boardFiles,
      excalidrawApiRef,
    ],
  );

  /* ─── cancel pending timers (used by scene manager) ─── */
  const cancelPendingTimers = useCallback(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    waitingSince.current = null;
    if (throttleTimer.current) {
      clearTimeout(throttleTimer.current);
      throttleTimer.current = null;
    }
  }, []);

  /* ─── leaving the board, or closing the tab, with edits that nobody confirmed ─── */
  const unconfirmedScene = () =>
    canEdit && (hasPending() || sync.isSaving()) ? latestRef.current : null;

  /** For a page that sends nothing more. False when something would be lost with it. */
  const keepEverything = () => {
    const scene = latestRef.current;
    return !scene || !wasEditor.current || keepCopy(scene.elements) === "kept";
  };

  const saveOnLeave = useEffectEvent(() => {
    if (isStopped()) {
      cancelPendingTimers();
      keepEverything();
      return;
    }
    const scene = unconfirmedScene();
    // A merged REST save reaches the room by itself; one over the socket does not.
    if (isGuest && scene) flushBroadcast();
    cancelPendingTimers();
    if (!scene) return;
    const saved = persistScene([...scene.elements], scene.appState, activeSceneIdRef.current, {
      leaving: true,
    });
    copy?.track(saved);
    if (isGuest) holdOpen(saved);
  });
  // A layout effect, because its cleanup runs before the one that closes the socket.
  useLayoutEffect(() => () => saveOnLeave(), []);

  const guardClosing = useEffectEvent((event: BeforeUnloadEvent) => {
    if (isStopped()) {
      // The copy has the work, and one more save would only send the page to the login again.
      if (!keepEverything()) event.preventDefault();
      return;
    }
    const scene = unconfirmedScene();
    if (!scene) return;
    event.preventDefault();
    if (!hasPending()) return;
    cancelPendingTimers();
    flushBroadcast();
    persistScene([...scene.elements], scene.appState, activeSceneIdRef.current);
  });
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => guardClosing(event);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const keepUnsaved = useEffectEvent(() => {
    const scene = latestRef.current;
    if (scene && wasEditor.current && keepCopy(scene.elements) === "no-room") sayNoRoom();
  });
  useEffect(() => {
    if (stopped) keepUnsaved();
  }, [stopped]);

  /* ─── flush save ─── */
  const flushSave = useCallback(async (): Promise<boolean> => {
    const api = excalidrawApiRef.current;
    if (!api) return true;
    const canvas = api.getSceneElementsIncludingDeleted();
    const isLosing = isStopped() && wasEditor.current && sync.unconfirmedIds(canvas).size > 0;
    if (!isLosing && (isStopped() || !canEdit)) return true;
    // Deleted elements too: the tombstone is what outranks older copies on the server.
    const scene = { elements: canvas, appState: api.getAppState() };
    latestRef.current = scene;
    flushBroadcast();
    return persistScene([...scene.elements], scene.appState, activeSceneIdRef.current);
  }, [canEdit, isStopped, sync, flushBroadcast, persistScene, activeSceneIdRef, excalidrawApiRef]);

  /* ─── derived values ─── */
  const uploads = useSyncExternalStore(boardFiles.subscribe, boardFiles.getState);
  const shownState = withUploads(saveState, uploads);
  const saveLabel = deriveSaveLabel(shownState, lastSavedAt.current);
  const saveColor = deriveSaveColor(shownState);

  return {
    saveState: shownState,
    saveLabel,
    saveColor,
    lastSavedAt: lastSavedAt.current,
    onChange,
    flushSave,
    onServerScene,
    cancelPendingTimers,
  };
}
