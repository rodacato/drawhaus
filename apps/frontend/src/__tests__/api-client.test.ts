import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { boardFilesApi } from "../api/board-files";
import { api, onOtherPerson, sentBy, setPageUser } from "../api/client";
import { commentsApi } from "../api/comments";
import { shareApi } from "../api/share";

const defaultAdapter = api.defaults.adapter;
let sent: InternalAxiosRequestConfig[];
const pageUsers = () => sent.map(({ headers }) => headers.get("X-Page-User") ?? null);

beforeEach(() => {
  sent = [];
  api.defaults.adapter = (async (config) => {
    sent.push(config);
    return { status: 200, statusText: "", headers: {}, config, data: {} };
  }) as AxiosAdapter;
});
afterEach(() => {
  api.defaults.adapter = defaultAdapter;
  setPageUser(null);
});

describe("the person of the page", () => {
  test("goes with every write of a comment, and not with what is only read", async () => {
    setPageUser("ana");
    await commentsApi.list("d1");
    await commentsApi.create("d1", { elementId: "e", body: "b" });
    await commentsApi.reply("d1", "t1", { body: "b" });
    await commentsApi.resolve("d1", "t1", true);
    await commentsApi.toggleLike("d1", "t1");
    await commentsApi.delete("d1", "t1");
    expect(pageUsers()).toEqual([null, "ana", "ana", "ana", "ana", "ana"]);
  });

  test("goes with the read of the share links, which are only for who made them", async () => {
    setPageUser("ana");
    await shareApi.list("d1");
    expect(pageUsers()).toEqual(["ana"]);
  });

  test("an image or a save stays of who made it, after somebody else signs in on the page", async () => {
    setPageUser("bob");
    const image = new Blob(["x"], { type: "image/png" });
    await boardFilesApi.put({ diagramId: "d1", userId: "ana" }, "f1", image);
    await api.post("/api/any", {}, sentBy("ana"));
    expect(pageUsers()).toEqual(["ana", "ana"]);
    expect(sent[0].headers.get("Content-Type")).toBe("image/png");
  });

  test("says whose write was refused", async () => {
    api.defaults.adapter = (async (config) => {
      const data = { ok: false, reason: "other-person" };
      const response = { status: 409, statusText: "", headers: {}, config, data };
      throw new AxiosError("409", "ERR_BAD_REQUEST", config, null, response);
    }) as AxiosAdapter;
    const listener = vi.fn();
    const stopListening = onOtherPerson(listener);
    setPageUser("ana");
    await expect(api.post("/api/any")).rejects.toThrow("409");
    stopListening();
    await expect(api.post("/api/any")).rejects.toThrow("409");
    expect(listener.mock.calls).toEqual([["ana"]]);
  });
});
