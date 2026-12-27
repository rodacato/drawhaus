import { test, expect } from "vitest";
import { createSocket } from "../lib/services/socket";

test("a board falls back to polling when WebSocket is blocked", () => {
  const socket = createSocket();
  socket.disconnect();
  expect(socket.io.opts).toMatchObject({
    transports: ["websocket", "polling"],
    tryAllTransports: true,
  });
});

test("a board never stops trying to connect, and waits 5 s at most between attempts", () => {
  const socket = createSocket();
  socket.disconnect();

  expect(socket.io.reconnection()).toBe(true);
  expect(socket.io.reconnectionAttempts()).toBe(Infinity);
  expect(socket.io.reconnectionDelayMax()).toBe(5_000);
});
