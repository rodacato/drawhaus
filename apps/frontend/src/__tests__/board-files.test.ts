import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { boardFilesApi } from "../api/board-files";
import { api } from "../api/client";
import { BoardFiles, filesFor, saveFilesOf, type Files } from "../lib/board-files";
import type { ExcalidrawApi } from "../lib/excalidraw";

const DATA_URL = "data:image/png;base64,iVBORw==";
const image = (fileId: string, more = {}) => ({
  id: `el-${fileId}`,
  type: "image",
  fileId,
  ...more,
});
const filesNamed = (...ids: string[]) =>
  Object.fromEntries(
    ids.map((id) => [id, { id, dataURL: DATA_URL, mimeType: "image/png", created: 1 }]),
  ) as unknown as Files;
const failure = (status?: number) => Object.assign(new Error("failed"), { response: { status } });
const editor = (files: Files = {}) => {
  const addFiles = vi.fn();
  return { api: { getFiles: () => files, addFiles } as unknown as ExcalidrawApi, addFiles };
};

let put: ReturnType<typeof vi.spyOn>;
let get: ReturnType<typeof vi.spyOn>;
let board: BoardFiles;

beforeEach(() => {
  put = vi.spyOn(boardFilesApi, "put").mockResolvedValue(undefined);
  get = vi
    .spyOn(boardFilesApi, "get")
    .mockImplementation(async () => new Blob(["x"], { type: "image/png" }));
  board = new BoardFiles({ diagramId: "d1" });
});
afterEach(() => {
  board.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("BoardFiles.save", () => {
  test("sends each image on the board once", async () => {
    const elements = [image("a"), image("a"), image("b", { isDeleted: true }), { type: "text" }];
    const files = filesNamed("a", "b", "not-on-the-board");

    board.save(elements, files);
    expect(board.getState()).toBe("saving");
    board.save(elements, files);
    await vi.waitFor(() => expect(board.getState()).toBe("idle"));
    board.save(elements, files);

    expect(put).toHaveBeenCalledTimes(1);
    const [address, id, blob] = put.mock.calls[0] as [object, string, Blob];
    expect([address, id, blob.type, blob.size]).toEqual([{ diagramId: "d1" }, "a", "image/png", 4]);
  });

  test("tries again after a failure, also when the board was closed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    put.mockRejectedValueOnce(failure());

    board.save([image("a")], filesNamed("a"));
    await vi.waitFor(() => expect(board.getState()).toBe("failing"));
    board.close();
    vi.advanceTimersByTime(1_000);
    vi.useRealTimers();

    await vi.waitFor(() => expect(board.getState()).toBe("idle"));
    expect(put).toHaveBeenCalledTimes(2);
  });

  test("an image placed without a network waits for it, however long, after the board is left", async () => {
    vi.useFakeTimers();
    board.onRefused = vi.fn();
    put.mockRejectedValue(failure());
    board.save([image("a")], filesNamed("a"));
    board.close();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(board.getState()).toBe("failing");
    expect(board.onRefused).not.toHaveBeenCalled();

    put.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(board.getState()).toBe("idle");
  });

  test("an image of a board that was left stops when the person signed out", async () => {
    vi.useFakeTimers();
    board.onRefused = vi.fn();
    put.mockRejectedValue(failure(401));
    board.save([image("a")], filesNamed("a"));
    await vi.advanceTimersByTimeAsync(0);
    expect(board.getState(), "the open board tries again").toBe("failing");
    board.close();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(board.getState()).toBe("idle");
    expect(board.onRefused).not.toHaveBeenCalled();
  });

  test("a stopped board sends nothing more, and does not hold the page", async () => {
    vi.useFakeTimers();
    put.mockRejectedValue(failure(401));
    board.save([image("a")], filesNamed("a"));
    await vi.advanceTimersByTimeAsync(0);
    board.stop();
    board.save([image("b")], filesNamed("b"));
    await vi.advanceTimersByTimeAsync(120_000);

    expect(put).toHaveBeenCalledTimes(1);
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
  });

  test("says when an image needs no more keeping, and stops for somebody else's session", async () => {
    const settled: string[] = [];
    board.onSettled = (id) => settled.push(id);
    board.onRefused = vi.fn();
    put.mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure(413));
    board.save([image("a"), image("b")], filesNamed("a", "b"));
    await vi.waitFor(() => expect(settled).toEqual(["a", "b"]));
    expect(board.onRefused).toHaveBeenCalledTimes(1);

    const other = { response: { status: 409, data: { reason: "other-person" } } };
    put.mockRejectedValueOnce(Object.assign(new Error("409"), other));
    board.save([image("c")], filesNamed("c"));
    await vi.waitFor(() => expect(board.getState()).toBe("idle"));
    expect(settled).toEqual(["a", "b"]);
    expect(board.onRefused, "it is not too large").toHaveBeenCalledTimes(1);
  });

  test("knows the boards of a person with images to send, also once they are closed", async () => {
    vi.useFakeTimers();
    const mine = new BoardFiles({ diagramId: "d7", userId: "ana" });
    let arrive = () => {};
    put.mockReturnValueOnce(new Promise<void>((resolve) => (arrive = resolve)));
    mine.save([image("a")], filesNamed("a"));
    mine.close();
    expect(BoardFiles.unsentBoardsOf("ana")).toEqual(["d7"]);
    expect(BoardFiles.unsentBoardsOf("bob")).toEqual([]);

    const sent = vi.fn();
    BoardFiles.sentAllOf("ana").then(sent);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).not.toHaveBeenCalled();
    arrive();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveBeenCalled();
    expect(BoardFiles.unsentBoardsOf("ana")).toEqual([]);

    put.mockRejectedValue(failure());
    mine.save([image("b")], filesNamed("b"));
    await vi.advanceTimersByTimeAsync(0);
    await BoardFiles.sentAllOf("ana");
    expect(BoardFiles.unsentBoardsOf("ana"), "it does not wait for a failure").toEqual(["d7"]);
    BoardFiles.stopAllOf("ana");
    expect(BoardFiles.unsentBoardsOf("ana")).toEqual([]);
  });

  test("knows which images the server does not have yet", async () => {
    put.mockResolvedValueOnce(undefined).mockRejectedValue(failure());
    const elements = [image("a"), image("b")];
    board.save([image("a")], filesNamed("a"));
    await vi.waitFor(() => expect(board.getState()).toBe("idle"));
    board.save(elements, filesNamed("a", "b"));
    expect(Object.keys(board.notSent(elements, filesNamed("a", "b", "c")))).toEqual(["b"]);
  });

  test("sends an image again when an undo brings it back", async () => {
    for (const elements of [[image("a")], [], [image("a")]]) {
      board.save(elements, filesNamed("a"));
      await vi.waitFor(() => expect(board.getState()).toBe("idle"));
    }

    expect(put).toHaveBeenCalledTimes(2);
  });

  test("tells about a refusal, and does not insist", async () => {
    board.onRefused = vi.fn();
    put.mockRejectedValue(failure(413));

    board.save([image("a")], filesNamed("a"));
    await vi.waitFor(() => expect(board.getState()).toBe("idle"));
    board.save([image("a")], filesNamed("a"));

    expect(board.onRefused).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledTimes(1);
  });

  test("the browser asks before it closes the page only while an image is on its way", async () => {
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    board.save([image("a")], filesNamed("a"));
    expect(closing()).toBe(true);
    await vi.waitFor(() => expect(board.getState()).toBe("idle"));
    expect(closing()).toBe(false);
  });
});

describe("BoardFiles.load", () => {
  test("brings only what the editor does not have, and again if it loses it", async () => {
    const { api: editorApi, addFiles } = editor(filesNamed("a"));

    board.load(editorApi, [image("a"), image("b")]);
    board.load(editorApi, [image("a"), image("b")]);

    await vi.waitFor(() => expect(addFiles).toHaveBeenCalledTimes(1));
    expect(addFiles.mock.calls[0][0]).toMatchObject([{ id: "b", mimeType: "image/png" }]);
    expect(get).toHaveBeenCalledTimes(1);
    board.save([image("b")], filesNamed("b"));
    expect(put).not.toHaveBeenCalled();

    board.load(editorApi, [image("b")]);
    await vi.waitFor(() => expect(addFiles).toHaveBeenCalledTimes(2));
  });

  test("waits for an image that somebody is still sending, and asks later for a lost one", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    get.mockRejectedValue(failure(404));
    const { api: editorApi, addFiles } = editor();

    board.load(editorApi, [image("a")]);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(get).toHaveBeenCalledTimes(7);
    board.load(editorApi, [image("a")]);
    expect(get).toHaveBeenCalledTimes(7);

    get.mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    await vi.advanceTimersByTimeAsync(60_000);
    board.load(editorApi, [image("a")]);
    vi.useRealTimers();
    await vi.waitFor(() => expect(addFiles).toHaveBeenCalledTimes(1));
  });
});

test("a document cannot send its content to another route", async () => {
  const sent = vi.spyOn(api, "put");
  put.mockRestore();
  const path = "../../../diagrams/d2/thumbnail";
  const json = { ...filesNamed("a").a, mimeType: "application/json" } as unknown as Files[string];

  expect(await saveFilesOf("d1", [image("a")], { a: json })).toBe(false);
  board.save([image(path)], filesNamed(path));
  await expect(boardFilesApi.put({ diagramId: "d1" }, path, new Blob())).rejects.toThrow();
  const named = { a: { ...filesNamed("a").a, id: path } } as unknown as Files;
  sent.mockResolvedValue(undefined);
  expect(await saveFilesOf("d1", [image("a")], named)).toBe(true);

  expect(sent.mock.calls.map(([url]) => url)).toEqual(["/api/board-files/diagram/d1/a"]);
});

test("a document cannot make the browser visit a URL", async () => {
  const visited = vi.spyOn(globalThis, "fetch");
  const files = filesNamed("a");
  files.a = { ...files.a, dataURL: "https://example.com/a.png" as typeof files.a.dataURL };

  expect(await saveFilesOf("d1", [image("a")], files)).toBe(false);
  expect(visited).not.toHaveBeenCalled();
});

test("says when a document lacks an image", async () => {
  expect(await saveFilesOf("d1", [image("a")], {})).toBe(false);
  expect(await saveFilesOf("d1", [], {})).toBe(true);
});

test("a lost image does not hide the others", async () => {
  get.mockRejectedValue(failure(404));
  const files = await filesFor("d1", [image("a"), image("lost")], filesNamed("a"));
  expect(Object.keys(files)).toEqual(["a"]);
});
