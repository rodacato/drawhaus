import type { SaveState, ConnectionState, ExcalidrawApi, PresenceUserWithSelf } from "@/lib/types";
import type { BoardFiles } from "@/lib/board-files";
import type { Recovery } from "./useRecovery";
import type { ExcalidrawProps } from "@excalidraw/excalidraw/types";
import type { CanvasPrefs } from "@/lib/hooks/useCanvasPrefs";

export type JoinMode =
  | { type: "authenticated"; roomId: string; /** Who opened the page. */ userId: string }
  | { type: "guest"; shareToken: string; guestName: string };

export type CollaborationOptions = {
  diagramId: string;
  joinMode: JoinMode;
  initialElements: unknown[];
  initialAppState: Record<string, unknown>;
  canvasPrefs: CanvasPrefs;
  onConflict?: ConflictCallback;
  onRemoteDelete?: RemoteDeleteCallback;
  onEditsReplaced?: EditsReplacedCallback;
  onImageRefused?: () => void;
  onCopyRefused?: () => void;
  /** `kept` when this browser has what the board could not save. */
  onTooLarge?: (kept: boolean) => void;
};

export type LockHolderInfo = { userId: string; userName: string };

export type ConflictCallback = (conflictIds: string[], fromUserId: string) => void;
export type RemoteDeleteCallback = (deletedIds: string[], fromUserId: string) => void;
export type EditsReplacedCallback = (discardedIds: string[]) => void;

/** "stopped": the browser may be signed in as somebody else, whose links are not for this page. */
export type ShareAccess = "allowed" | "read-only" | "stopped";

export type CollaborationState = {
  saveState: SaveState;
  connectionState: ConnectionState;
  connectionError: string | null;
  presenceUsers: PresenceUserWithSelf[];
  userRole: string | null;
  followingUserId: string | null;
  setFollowingUserId: (id: string | null) => void;
  toolbarOpen: boolean;
  setToolbarOpen: (open: boolean) => void;
  initialData: { elements: unknown[]; appState: Record<string, unknown> };
  /** From the role the room join granted; false until the join answers. */
  canEdit: boolean;
  shareAccess: ShareAccess;
  /** The page sends nothing more until it is loaded again. */
  stopped: boolean;
  viewModeEnabled: boolean;
  saveLabel: string;
  saveColor: string;
  lastSavedAt: string | null;
  activeSceneId: string | null;
  selfUserId: string | null;
  flushSave: () => Promise<boolean>;
  excalidrawApiRef: React.MutableRefObject<ExcalidrawApi | null>;
  boardFiles: BoardFiles;
  recovery: Recovery;
  socketRef: React.MutableRefObject<import("socket.io-client").Socket | null>;
  onExcalidrawApi: (api: ExcalidrawApi | null) => void;
  editorPresence: Pick<
    ExcalidrawProps,
    "onInitialize" | "isCollaborating" | "onPointerUpdate" | "onUserFollow" | "userToFollow"
  >;
  onChange: (elements: readonly unknown[], appState: Record<string, unknown>) => void;
  // Edit lock
  editLockHolder: LockHolderInfo | null;
  hasEditLock: boolean;
  tryAcquireEditLock: () => void;
  queuePosition: number;
  lockTimeRemaining: number | null;
  // Raise hand
  raisedHands: Set<string>;
  raiseHand: () => void;
  lowerHand: () => void;
  isHandRaised: boolean;
};
