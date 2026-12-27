import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { snapshotsApi } from "@/api/snapshots";
import type { BoardFiles } from "@/lib/board-files";
import { jsonSafe, mergeElements } from "@/lib/collaboration";
import {
  applyLocalScene,
  restoreElements,
  savedAppState,
  type ExcalidrawApi,
} from "@/lib/excalidraw";
import { newerThan, type UnsavedCopy, type UnsavedWork } from "@/lib/unsaved-copy";

/** `left` behind by an earlier visit, or taken off this canvas because the scene was `replaced`. */
export type RecoveryOffer = UnsavedWork & {
  reason: "left" | "replaced";
  /** Whether this browser still has all of it after the page closes. */
  kept: boolean;
};

export interface Recovery {
  offer: RecoveryOffer | null;
  /** False when the board has them again but the server does not yet. */
  recover: () => Promise<boolean>;
  /** Only for who has an account. */
  saveAsVersion: (() => Promise<void>) | null;
  discard: () => void;
}

export interface UseRecoveryParams {
  diagramId: string;
  /** Null for a guest, and until the room says who this is. */
  copy: UnsavedCopy | null;
  /** The scene that the server sent first, once the canvas shows it and the person can edit. */
  firstScene: readonly unknown[] | null;
  excalidrawApiRef: React.MutableRefObject<ExcalidrawApi | null>;
  boardFiles: BoardFiles;
  flushSave: () => Promise<boolean>;
}

type ImageElement = { fileId?: string | null; isDeleted?: boolean };
type Versioned = { id?: string; version?: number; versionNonce?: number };
const stamp = (el: unknown) => {
  const { id, version, versionNonce } = el as Versioned;
  return `${id}@${version}#${versionNonce}`;
};

export function useRecovery({
  diagramId,
  copy,
  firstScene,
  excalidrawApiRef,
  boardFiles,
  flushSave,
}: UseRecoveryParams): Recovery & {
  offerReplaced: (elements: readonly unknown[], server: readonly unknown[]) => string[];
} {
  const [offer, setOffer] = useState<RecoveryOffer | null>(null);
  const canvasElements = useCallback(
    () => excalidrawApiRef.current?.getSceneElementsIncludingDeleted() ?? [],
    [excalidrawApiRef],
  );

  /* ─── what an earlier visit left behind ─── */
  /** The images whose element was saved, but not they themselves. */
  const imagesLeftBehind = async (from: UnsavedCopy, server: readonly unknown[]) => {
    const work = from.read();
    const waiting = new Set((work?.elements as ImageElement[] | undefined)?.map((el) => el.fileId));
    const here = excalidrawApiRef.current?.getFiles() ?? {};
    const ids = Object.keys(work?.files ?? {}).filter((id) => !waiting.has(id) && !here[id]);
    const onBoard = (server as ImageElement[]).filter(
      ({ fileId, isDeleted }) => !isDeleted && fileId && ids.includes(fileId),
    );
    const missing = await boardFiles.missing([...new Set(onBoard.map((el) => String(el.fileId)))]);
    from.forgetFiles(ids.filter((id) => !missing.includes(id)));
    return onBoard.filter(({ fileId }) => missing.includes(String(fileId)));
  };

  const offerLeftBehind = useEffectEvent(
    async (from: UnsavedCopy, server: readonly unknown[], isOpen: () => boolean) => {
      from.forget(server);
      const images = await imagesLeftBehind(from, server);
      const work = from.read();
      if (!work || !isOpen()) return;
      // What was drawn since the board opened is on the canvas, and waits for its own save.
      const shown = new Set(canvasElements().map(stamp));
      const elements = work.elements.filter((el) => !shown.has(stamp(el))).concat(images);
      if (elements.length > 0) setOffer({ ...work, elements, reason: "left", kept: true });
    },
  );
  useEffect(() => {
    if (!copy || !firstScene) return;
    let left = false;
    copy.settled().then(() => {
      if (!left) return offerLeftBehind(copy, firstScene, () => !left);
    });
    return () => {
      left = true;
    };
  }, [copy, firstScene]);

  /* ─── what a replace of the scene took off the canvas ─── */
  const offerReplaced = useCallback(
    (dropped: readonly unknown[], server: readonly unknown[]): string[] => {
      const elements = jsonSafe(newerThan(dropped, server));
      if (elements.length === 0) return [];
      const files = boardFiles.notSent(elements, excalidrawApiRef.current?.getFiles() ?? {});
      const kept = copy?.keep(elements, files) === "kept";
      setOffer((open) => ({
        elements: mergeElements(elements, open?.elements ?? []),
        files: { ...open?.files, ...files },
        savedAt: new Date().toISOString(),
        reason: "replaced",
        kept: kept && (open?.kept ?? true),
      }));
      return (elements as { id: string }[]).map(({ id }) => id);
    },
    [boardFiles, copy, excalidrawApiRef],
  );

  /* ─── an offer that only this page has is lost when it closes ─── */
  const onlyHere = offer !== null && !offer.kept;
  useEffect(() => {
    if (!onlyHere) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [onlyHere]);

  const recover = async () => {
    const api = excalidrawApiRef.current;
    if (!api || !offer) return false;
    // An older version of the editor may have written them.
    const mine = await restoreElements(offer.elements).catch(() => offer.elements);
    api.addFiles(Object.values(offer.files));
    const elements = mergeElements(mine, [...canvasElements()]);
    applyLocalScene(api, { elements });
    boardFiles.save(elements, offer.files);
    setOffer(null);
    // The copy goes away with the save that carries them, not before.
    return flushSave();
  };

  const discard = () => {
    if (offer) {
      copy?.forget(offer.elements);
      copy?.forgetFiles(Object.keys(offer.files));
    }
    setOffer(null);
  };

  const saveAsVersion = async () => {
    const api = excalidrawApiRef.current;
    if (!api || !offer) throw new Error("The board is not ready");
    const elements = mergeElements(offer.elements, [...canvasElements()]);
    await snapshotsApi.create(
      diagramId,
      `Unsaved changes (${new Date(offer.savedAt).toLocaleString()})`,
      jsonSafe({ elements, appState: savedAppState({ ...api.getAppState() }) }),
    );
    boardFiles.save(elements, offer.files);
    // The images go from the copy when the server has them.
    copy?.forget(offer.elements);
    setOffer(null);
  };

  return { offer, recover, discard, saveAsVersion: copy ? saveAsVersion : null, offerReplaced };
}
