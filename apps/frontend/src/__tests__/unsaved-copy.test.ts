import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Files } from "../lib/board-files";
import {
  boardsWithUnsavedWork,
  dropOldCopies,
  forgetPerson,
  newerThan,
  UnsavedCopy,
  welcomePerson,
} from "../lib/unsaved-copy";

const el = (id: string, version = 1, more = {}) => ({ id, version, versionNonce: 5, ...more });
const file = (id: string, size = 1) =>
  ({ [id]: { id, dataURL: "x".repeat(size) } }) as unknown as Files;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("newerThan", () => {
  test("keeps what the server lacks or has an older copy of", () => {
    const mine = [el("new"), el("edited", 4), el("same", 2), el("behind", 1)];
    const server = [el("edited", 3), el("same", 2), el("behind", 6), el("theirs")];
    expect(newerThan(mine, server)).toEqual([el("new"), el("edited", 4)]);
  });
});

describe("UnsavedCopy", () => {
  test("adds up what each save could not deliver, and lets go of what the server has", () => {
    const copy = new UnsavedCopy("ana", "d1");
    copy.keep([el("a", 1)], {});
    copy.keep([el("a", 3), el("b", 1)], {});
    // The same board in another tab, which saved an older `a`, and something else.
    new UnsavedCopy("ana", "d1").forget([el("a", 2), el("b", 1), el("other", 9)]);

    expect(copy.read()?.elements).toEqual([el("a", 3)]);
    copy.forget([el("a", 3)]);
    expect(copy.read()).toBeNull();
    expect(localStorage).toHaveLength(0);
  });

  test("belongs to one person and one board", () => {
    new UnsavedCopy("ana", "d1").keep([el("a")], {});
    expect(new UnsavedCopy("bob", "d1").read()).toBeNull();
    expect(new UnsavedCopy("ana", "d2").read()).toBeNull();
    expect(boardsWithUnsavedWork("ana")).toEqual(["d1"]);
    expect(boardsWithUnsavedWork("bob")).toEqual([]);
  });

  test("without room for an image it keeps the elements, and without any it says so", () => {
    const copy = new UnsavedCopy("ana", "d1");
    const store = Storage.prototype.setItem;
    let room = 1_000;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (value.length > room) throw new DOMException("full", "QuotaExceededError");
      store.call(this, key, value);
    });
    const image = el("i", 1, { type: "image", fileId: "f" });

    expect(copy.keep([image], file("f", 2_000))).toBe("without-images");
    expect(copy.read()).toMatchObject({ elements: [image], files: {} });

    room = 10;
    expect(copy.keep([el("more")], {})).toBe("no-room");
    expect(copy.read()?.elements, "what was kept before stays").toEqual([image]);
  });

  test("keeps an image until the server has it, also after its element is saved", () => {
    const copy = new UnsavedCopy("ana", "d1");
    const image = el("i", 1, { type: "image", fileId: "f" });
    copy.keep([image, el("a")], file("f"));
    copy.keep([el("a", 2)], {});
    expect(Object.keys(copy.read()!.files)).toEqual(["f"]);
    copy.forget([image, el("a", 2)]);
    expect(copy.read()).toMatchObject({ elements: [], files: file("f") });
    copy.forgetFiles(["f"]);
    expect(copy.read()).toBeNull();
    expect(localStorage).toHaveLength(0);
  });

  test("a copy that cannot be read is no copy", () => {
    localStorage.setItem("drawhaus_unsaved_ana_d1", "{broken");
    expect(new UnsavedCopy("ana", "d1").read()).toBeNull();
  });
});

describe("signing out", () => {
  test("deletes the copies of that person, and a tab left open cannot write them again", () => {
    const copy = new UnsavedCopy("ana", "d1");
    const other = new UnsavedCopy("bob", "d1");
    copy.keep([el("a")], {});
    other.keep([el("b")], {});

    forgetPerson("ana");
    expect(copy.keep([el("late")], {})).toBe("signed-out");
    expect(copy.keep([], {}), "nothing would be lost").toBe("kept");

    expect(copy.read()).toBeNull();
    expect(other.read()?.elements).toEqual([el("b")]);
    welcomePerson("ana");
    copy.keep([el("again")], {});
    expect(copy.read()?.elements).toEqual([el("again")]);
  });

  test("copies in the old formats are deleted", () => {
    const deleteDatabase = vi.fn();
    vi.stubGlobal("indexedDB", { deleteDatabase });
    localStorage.setItem("drawhaus_scene_d1", "{}");
    localStorage.setItem("drawhaus_view", "list");
    dropOldCopies();
    vi.unstubAllGlobals();

    expect(Object.keys(localStorage)).toEqual(["drawhaus_view"]);
    expect(deleteDatabase).toHaveBeenCalledWith("drawhaus_offline");
  });
});
