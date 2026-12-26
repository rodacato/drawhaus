import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { boardFilesApi, isFileId, type BoardAddress } from "@/api/board-files";
import type { ExcalidrawApi } from "@/lib/excalidraw";

export type Files = Record<string, BinaryFileData>;

type ImageElement = { type?: string; isDeleted?: boolean; fileId?: string | null };

/** `failing` means that at least one image is waiting to be sent again. */
export type UploadState = "idle" | "saving" | "failing";

const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];
const LAST_DELAY_MS = 30_000;
/** How long to wait before asking again for an image that nobody seems to have. */
const MISSING_FOR_MS = 60_000;
const WORTH_RETRYING = new Set([401, 408, 429]);

function fileIdsOf(elements: readonly unknown[]): string[] {
  const ids = (elements as readonly ImageElement[])
    .filter((el) => el.type === "image" && !el.isDeleted)
    .map((el) => el.fileId)
    .filter(isFileId);
  return [...new Set(ids)];
}

/** The server will never take it, so there is no use in sending it again. */
function isRefusal(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const status = (error as { response?: { status?: number } }).response?.status;
  return status !== undefined && status >= 400 && status < 500 && !WORTH_RETRYING.has(status);
}

async function send(board: BoardAddress, id: string, file: BinaryFileData): Promise<void> {
  // Files also come from an imported document, which must not make the browser visit a URL.
  if (!file.dataURL.startsWith("data:")) throw new TypeError("Not a data URL");
  const content = await (await fetch(file.dataURL)).arrayBuffer();
  await boardFilesApi.put(board, id, new Blob([content], { type: file.mimeType }));
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function download(board: BoardAddress, id: string): Promise<BinaryFileData> {
  const blob = await boardFilesApi.get(board, id);
  const dataURL = await toDataUrl(blob);
  return { id, dataURL, mimeType: blob.type, created: Date.now() } as BinaryFileData;
}

const askBeforeClosing = (event: BeforeUnloadEvent) => event.preventDefault();

/**
 * Keeps the images of one open board on the server. A scene only has the id of each image, and the
 * content travels apart from it: once, because the content of an id never changes.
 */
export class BoardFiles {
  onRefused: (() => void) | undefined;

  private readonly settled = new Set<string>();
  private readonly uploads = new Map<string, "sending" | "waiting">();
  private readonly asking = new Set<string>();
  private readonly missingUntil = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private closed = false;

  constructor(private readonly board: BoardAddress) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): UploadState => {
    if (this.uploads.size === 0) return "idle";
    return [...this.uploads.values()].includes("waiting") ? "failing" : "saving";
  };

  /**
   * Sends the images that this browser has and the server does not. It goes on after the board is
   * closed, and until it ends the browser asks before it closes the page.
   */
  save(elements: readonly unknown[], files: Files): void {
    const ids = fileIdsOf(elements);
    // The server may delete a file that left the board, so an undo sends it again.
    for (const id of this.settled) if (!ids.includes(id)) this.settled.delete(id);
    for (const id of ids) {
      if (!files[id] || this.settled.has(id) || this.uploads.has(id)) continue;
      this.upload(id, files[id], 0);
    }
  }

  /** Brings the images that the scene names and the editor does not have. */
  load(api: ExcalidrawApi, elements: readonly unknown[]): void {
    const files = api.getFiles();
    for (const id of fileIdsOf(elements)) {
      if (files[id] || this.asking.has(id)) continue;
      const missingUntil = this.missingUntil.get(id);
      if (missingUntil !== undefined && Date.now() < missingUntil) continue;
      this.asking.add(id);
      this.bring(api, id, missingUntil === undefined ? 0 : RETRY_DELAYS_MS.length);
    }
  }

  open(): void {
    this.closed = false;
  }

  close(): void {
    this.closed = true;
  }

  private setUpload(id: string, state: "sending" | "waiting" | null): void {
    if (state) this.uploads.set(id, state);
    else this.uploads.delete(id);
    if (this.uploads.size > 0) window.addEventListener("beforeunload", askBeforeClosing);
    else window.removeEventListener("beforeunload", askBeforeClosing);
    this.listeners.forEach((listener) => listener());
  }

  private async upload(id: string, file: BinaryFileData, attempt: number): Promise<void> {
    this.setUpload(id, "sending");
    try {
      await send(this.board, id, file);
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt] ?? (this.closed ? undefined : LAST_DELAY_MS);
      if (!isRefusal(error) && delay !== undefined) {
        this.setUpload(id, "waiting");
        setTimeout(() => this.upload(id, file, attempt + 1), delay);
        return;
      }
      this.onRefused?.();
    }
    this.settled.add(id);
    this.setUpload(id, null);
  }

  private async bring(api: ExcalidrawApi, id: string, attempt: number): Promise<void> {
    if (this.closed) {
      this.asking.delete(id);
      return;
    }
    try {
      const file = await download(this.board, id);
      this.settled.add(id);
      this.missingUntil.delete(id);
      if (!this.closed) api.addFiles([file]);
      this.asking.delete(id);
    } catch {
      // The person who placed it may still be sending it.
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay !== undefined) {
        setTimeout(() => this.bring(api, id, attempt + 1), delay);
        return;
      }
      this.missingUntil.set(id, Date.now() + MISSING_FOR_MS);
      this.asking.delete(id);
    }
  }
}

/** The files that `elements` need, from those at hand or from the server. A lost one is left out. */
export async function filesFor(
  diagramId: string,
  elements: readonly unknown[],
  atHand: Files,
): Promise<Files> {
  const found = await Promise.all(
    fileIdsOf(elements).map(async (id) => {
      const file = atHand[id] ?? (await download({ diagramId }, id).catch(() => null));
      return [id, file] as const;
    }),
  );
  return Object.fromEntries(found.filter(([, file]) => file !== null)) as Files;
}

/** For a diagram that was just created from a document or a version. False when some are missing. */
export async function saveFilesOf(
  diagramId: string,
  elements: readonly unknown[],
  files: Files,
): Promise<boolean> {
  const sent = await Promise.allSettled(
    fileIdsOf(elements).map(async (id) => {
      if (!files[id]) throw new TypeError("Missing");
      await send({ diagramId }, id, files[id]);
    }),
  );
  return sent.every(({ status }) => status === "fulfilled");
}
