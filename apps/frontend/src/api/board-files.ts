import { api, sentBy } from "./client";

/** Members reach the images of a board by its id, and guests by their share link. */
export type BoardAddress = { diagramId: string; userId?: string } | { shareToken: string };

const UPLOAD_TIMEOUT_MS = 120_000;
const FILE_ID = /^[\w-]{1,64}$/;
const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jfif",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/x-icon",
  "image/svg+xml",
]);

/** Ids come from documents that other people made, and one with `../` would name another route. */
export const isFileId = (id: unknown): id is string => typeof id === "string" && FILE_ID.test(id);

export const isImageType = (type: string): boolean => IMAGE_TYPES.has(type);

const urlOf = (board: BoardAddress, fileId: string) => {
  if (!isFileId(fileId)) throw new TypeError("Not a file id");
  const place =
    "shareToken" in board
      ? `shared/${encodeURIComponent(board.shareToken)}`
      : `diagram/${encodeURIComponent(board.diagramId)}`;
  return `/api/board-files/${place}/${fileId}`;
};

export const boardFilesApi = {
  get: async (board: BoardAddress, fileId: string): Promise<Blob> =>
    api.get(urlOf(board, fileId), { responseType: "blob" }),

  put: async (board: BoardAddress, fileId: string, image: Blob): Promise<void> => {
    if (!isImageType(image.type)) throw new TypeError("Not an image");
    await api.put(urlOf(board, fileId), image, {
      headers: {
        "Content-Type": image.type,
        ...("userId" in board ? sentBy(board.userId).headers : {}),
      },
      timeout: UPLOAD_TIMEOUT_MS,
    });
  },
};
