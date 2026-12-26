import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type { PointerBatcher, UserIdleState } from "@excalidraw/excalidraw";
import type { ExcalidrawProps, SocketId } from "@excalidraw/excalidraw/types";
import { SELECTION_THROTTLE_MS } from "@/lib/collaboration";
import type { PresenceUser, ExcalidrawApi, PresenceUserWithSelf } from "@/lib/types";
import { applyRemoteScene, loadExcalidraw } from "@/lib/excalidraw";

export type OnPointerUpdate = NonNullable<ExcalidrawProps["onPointerUpdate"]>;

const IDLE_MS = 60_000;
const IDLE_CHECK_MS = 5_000;
/** The server refuses more. */
const MAX_SHARED_SELECTION = 500;

export interface UsePresenceParams {
  socketRef: React.MutableRefObject<Socket | null>;
  socketGeneration: number;
  diagramId: string;
  excalidrawApiRef: React.MutableRefObject<ExcalidrawApi | null>;
  followingUserIdRef: React.MutableRefObject<string | null>;
  followedViewportRef: React.MutableRefObject<{
    scrollX: number;
    scrollY: number;
    zoom: number;
  } | null>;
  selfUserId: string | null;
  /** The editor has its first scene, and can be told who else is here. */
  editorReady: boolean;
}

export interface UsePresenceReturn {
  presenceUsers: PresenceUserWithSelf[];
  followingUserId: string | null;
  setFollowingUserId: (id: string | null) => void;
  onPointerUpdate: OnPointerUpdate;
  onSelectionChange: (appState: Record<string, unknown>) => void;
  raisedHands: Set<string>;
  raiseHand: () => void;
  lowerHand: () => void;
  isHandRaised: boolean;
}

export function usePresence({
  socketRef,
  socketGeneration,
  diagramId,
  excalidrawApiRef,
  followingUserIdRef,
  followedViewportRef,
  selfUserId,
  editorReady,
}: UsePresenceParams): UsePresenceReturn {
  const [presenceUsers, setPresenceUsers] = useState<PresenceUser[]>([]);
  const [followingUserId, setFollowingUserId] = useState<string | null>(null);
  const [raisedHands, setRaisedHands] = useState<Set<string>>(new Set());
  const [isHandRaised, setIsHandRaised] = useState(false);

  /* ─── the others, as the editor knows them ─── */
  const [selections, setSelections] = useState<Record<string, readonly string[]>>({});
  const lastSeenRef = useRef(new Map<string, number>());
  const [idleUsers, setIdleUsers] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      const idle = [...lastSeenRef.current].filter(([, seen]) => now - seen >= IDLE_MS);
      setIdleUsers((prev) =>
        idle.length === prev.size && idle.every(([id]) => prev.has(id))
          ? prev
          : new Set(idle.map(([id]) => id)),
      );
    }, IDLE_CHECK_MS);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const api = excalidrawApiRef.current;
    if (!api || !editorReady) return;
    const others = presenceUsers.filter((u) => u.userId !== selfUserId);
    api.updateScene({
      collaborators: new Map(
        others.map(({ userId, name }) => [
          userId as SocketId,
          {
            id: userId,
            socketId: userId as SocketId,
            username: name,
            selectedElementIds: Object.fromEntries(
              (selections[userId] ?? []).map((id) => [id, true as const]),
            ),
            userState: (idleUsers.has(userId) ? "idle" : "active") as UserIdleState,
          },
        ]),
      ),
    });
  }, [presenceUsers, selections, idleUsers, selfUserId, editorReady, excalidrawApiRef]);

  /* ─── sync followingUserIdRef ─── */
  useEffect(() => {
    followingUserIdRef.current = followingUserId;
    if (!followingUserId) followedViewportRef.current = null;
  }, [followingUserId, followingUserIdRef, followedViewportRef]);

  /* ─── stop following if user leaves ─── */
  useEffect(() => {
    if (followingUserId && !presenceUsers.some((u) => u.userId === followingUserId)) {
      setFollowingUserId(null);
    }
  }, [presenceUsers, followingUserId]);

  /* ─── Mejora 2: request viewport when starting to follow ─── */
  useEffect(() => {
    if (followingUserId) {
      socketRef.current?.emit("request-viewport", {
        roomId: diagramId,
        targetUserId: followingUserId,
      });
    }
  }, [followingUserId, diagramId, socketRef]);

  const selectionRef = useRef<{ sent: string; timer: ReturnType<typeof setTimeout> | null }>({
    sent: "",
    timer: null,
  });
  const latestSelectionRef = useRef<string[]>([]);

  /* ─── Mejora 1: socket event listeners — use socketGeneration as dep ─── */
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const handlePresence = ({ users }: { users: PresenceUser[] }) => {
      setPresenceUsers(users);
      // Somebody came or went, maybe this person after a cut. Nobody else keeps the selection.
      const elementIds = latestSelectionRef.current;
      if (elementIds.length === 0) return;
      selectionRef.current.sent = elementIds.join();
      socket.emit("selection-change", { roomId: diagramId, elementIds });
    };

    const handlePointerMoved = ({
      userId,
      ...update
    }: { userId: string } & Parameters<ExcalidrawApi["updateCollaboratorPointer"]>[1]) => {
      // Another tab of the same person.
      if (userId === selfUserId) return;
      lastSeenRef.current.set(userId, Date.now());
      excalidrawApiRef.current?.updateCollaboratorPointer(userId as SocketId, update);
    };

    const handleSelectionChanged = ({
      userId,
      elementIds,
    }: {
      userId: string;
      elementIds: string[];
    }) => {
      lastSeenRef.current.set(userId, Date.now());
      setSelections((prev) => ({ ...prev, [userId]: elementIds }));
    };

    const handleCursorLeft = ({ userId }: { userId: string }) => {
      lastSeenRef.current.delete(userId);
      setSelections(({ [userId]: _, ...rest }) => rest);
    };

    const handleViewport = ({
      userId,
      scrollX,
      scrollY,
      zoom,
    }: {
      userId: string;
      scrollX: number;
      scrollY: number;
      zoom: number;
    }) => {
      if (followingUserIdRef.current !== userId) return;
      followedViewportRef.current = { scrollX, scrollY, zoom };
      const api = excalidrawApiRef.current;
      if (api) applyRemoteScene(api, { appState: { scrollX, scrollY, zoom: { value: zoom } } });
    };

    /* ─── Mejora 2: respond to viewport requests from followers ─── */
    const handleProvideViewport = () => {
      const api = excalidrawApiRef.current;
      if (!api) return;
      const appState = api.getAppState();
      const zoom = (appState.zoom as { value: number })?.value ?? 1;
      socket.emit("viewport-update", {
        roomId: diagramId,
        scrollX: appState.scrollX,
        scrollY: appState.scrollY,
        zoom,
      });
    };

    const handleHandRaised = ({ userId }: { userId: string }) => {
      setRaisedHands((prev) => new Set(prev).add(userId));
    };
    const handleHandLowered = ({ userId }: { userId: string }) => {
      setRaisedHands((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    };

    socket.on("room-presence", handlePresence);
    socket.on("pointer-moved", handlePointerMoved);
    socket.on("selection-changed", handleSelectionChanged);
    socket.on("cursor-left", handleCursorLeft);
    socket.on("viewport-updated", handleViewport);
    socket.on("provide-viewport", handleProvideViewport);
    socket.on("hand-raised", handleHandRaised);
    socket.on("hand-lowered", handleHandLowered);

    return () => {
      socket.off("room-presence", handlePresence);
      socket.off("pointer-moved", handlePointerMoved);
      socket.off("selection-changed", handleSelectionChanged);
      socket.off("cursor-left", handleCursorLeft);
      socket.off("viewport-updated", handleViewport);
      socket.off("provide-viewport", handleProvideViewport);
      socket.off("hand-raised", handleHandRaised);
      socket.off("hand-lowered", handleHandLowered);
    };
  }, [
    socketGeneration,
    diagramId,
    socketRef,
    excalidrawApiRef,
    followingUserIdRef,
    followedViewportRef,
    selfUserId,
  ]);

  /* ─── tell the others where the pointer is, in the coordinates of the drawing ─── */
  const batcherRef = useRef<PointerBatcher | null>(null);
  useEffect(() => {
    if (!editorReady) return;
    let batcher: PointerBatcher | null = null;
    let left = false;
    const onHidden = () => {
      if (document.hidden) batcher?.stop();
    };
    loadExcalidraw()
      .then((excalidraw) => {
        if (left) return;
        batcher = new excalidraw.PointerBatcher(({ pointer, button, samples }, { volatile }) => {
          const socket = socketRef.current;
          const sender = volatile ? socket?.volatile : socket;
          sender?.emit("pointer-move", { roomId: diagramId, pointer, button, samples, volatile });
        });
        batcherRef.current = batcher;
      })
      .catch(() => {});
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      left = true;
      document.removeEventListener("visibilitychange", onHidden);
      batcher?.reset();
      batcherRef.current = null;
    };
  }, [editorReady, diagramId, socketRef]);

  const lastPointerRef = useRef<Parameters<OnPointerUpdate>[0] | null>(null);
  const onPointerUpdate = useCallback<OnPointerUpdate>((update) => {
    lastPointerRef.current = update;
    batcherRef.current?.push(update.pointer, update.button);
  }, []);

  /* ─── the view can move under a mouse that does not, and the editor says nothing then ─── */
  useEffect(() => {
    const api = excalidrawApiRef.current;
    if (!editorReady || !api) return;
    let mouse: { x: number; y: number } | null = null;
    const onPointerMove = (event: PointerEvent) => {
      const onCanvas = event.target instanceof Element && event.target.closest(".excalidraw");
      // A finger that moves the view does not point at anything.
      if (onCanvas)
        mouse = event.pointerType === "touch" ? null : { x: event.clientX, y: event.clientY };
    };
    const unsubscribe = api.onScrollChange((scrollX, scrollY, zoom) => {
      const last = lastPointerRef.current;
      if (!mouse || !last) return;
      const { offsetLeft, offsetTop } = api.getAppState();
      const x = (mouse.x - offsetLeft) / zoom.value - scrollX;
      const y = (mouse.y - offsetTop) / zoom.value - scrollY;
      batcherRef.current?.push({ ...last.pointer, x, y }, last.button);
    });
    // Before the editor, which moves the view when the person drags it.
    window.addEventListener("pointermove", onPointerMove, { capture: true });
    return () => {
      unsubscribe();
      window.removeEventListener("pointermove", onPointerMove, { capture: true });
    };
  }, [editorReady, excalidrawApiRef]);

  useEffect(() => {
    const selection = selectionRef.current;
    return () => {
      if (selection.timer) clearTimeout(selection.timer);
      selection.timer = null;
    };
  }, []);

  const onSelectionChange = useCallback(
    (appState: Record<string, unknown>) => {
      const selected = (appState.selectedElementIds ?? {}) as Record<string, boolean>;
      latestSelectionRef.current = Object.keys(selected).slice(0, MAX_SHARED_SELECTION);
      const selection = selectionRef.current;
      if (selection.timer || latestSelectionRef.current.join() === selection.sent) return;
      selection.timer = setTimeout(() => {
        selection.timer = null;
        const elementIds = latestSelectionRef.current;
        if (elementIds.join() === selection.sent) return;
        selection.sent = elementIds.join();
        socketRef.current?.emit("selection-change", { roomId: diagramId, elementIds });
      }, SELECTION_THROTTLE_MS);
    },
    [diagramId, socketRef],
  );

  /* ─── raise / lower hand ─── */
  const raiseHand = useCallback(() => {
    socketRef.current?.emit("raise-hand", { roomId: diagramId });
    setIsHandRaised(true);
    setRaisedHands((prev) => (selfUserId ? new Set(prev).add(selfUserId) : prev));
  }, [diagramId, selfUserId, socketRef]);

  const lowerHand = useCallback(() => {
    socketRef.current?.emit("lower-hand", { roomId: diagramId });
    setIsHandRaised(false);
    setRaisedHands((prev) => {
      if (!selfUserId) {
        return prev;
      }
      const next = new Set(prev);
      next.delete(selfUserId);
      return next;
    });
  }, [diagramId, selfUserId, socketRef]);

  /* ─── clear raised hands for users who leave ─── */
  useEffect(() => {
    const currentIds = new Set(presenceUsers.map((u) => u.userId));
    setRaisedHands((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of prev) {
        if (!currentIds.has(id)) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [presenceUsers]);

  /* ─── derived: map presence with self ─── */
  // The editor gets props that come from this: a new array on each render would render it forever.
  const mappedPresenceUsers = useMemo<PresenceUserWithSelf[]>(
    () => presenceUsers.map((u) => ({ ...u, isSelf: u.userId === selfUserId })),
    [presenceUsers, selfUserId],
  );

  return {
    presenceUsers: mappedPresenceUsers,
    followingUserId,
    setFollowingUserId,
    onPointerUpdate,
    onSelectionChange,
    raisedHands,
    raiseHand,
    lowerHand,
    isHandRaised,
  };
}
