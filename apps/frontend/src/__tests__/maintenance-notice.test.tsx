import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { api } from "@/api/client";
import { createSocket } from "@/lib/services/socket";
import { MaintenanceNotice } from "@/components/MaintenanceNotice";

const defaultAdapter = api.defaults.adapter;
let maintenanceMode: boolean;
let statusRequests: number;
let refusal: { status: number; data: unknown };

const server: AxiosAdapter = async (config) => {
  const base = { statusText: "", headers: {}, config };
  if (config.url === "/api/site/status") {
    statusRequests += 1;
    return { ...base, status: 200, data: { maintenanceMode } };
  }
  throw new AxiosError("refused", "ERR", config, null, { ...base, ...refusal });
};

beforeEach(() => {
  vi.useFakeTimers();
  maintenanceMode = true;
  statusRequests = 0;
  refusal = { status: 503, data: { error: "Under maintenance", code: "maintenance" } };
  api.defaults.adapter = server;
});

afterEach(() => {
  api.defaults.adapter = defaultAdapter;
  vi.useRealTimers();
});

async function saveSomething() {
  await act(async () => {
    await api.put("/api/diagrams/d1/thumbnail", {}).catch(() => {});
  });
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("MaintenanceNotice", () => {
  test("says that nothing is saved from the first refused request until maintenance ends", async () => {
    render(<MaintenanceNotice />);
    expect(screen.queryByRole("alert")).toBeNull();

    await saveSomething();
    expect(screen.getByRole("alert").textContent).toMatch(/nothing is saved until it ends/);

    await wait(150_000);
    expect(screen.getByRole("alert")).toBeTruthy();

    maintenanceMode = false;
    await wait(75_000);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/Maintenance is over/);

    act(() => screen.getByRole("button", { name: "Dismiss" }).click());
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("asks once a minute at most, and never from a tab that nobody sees", async () => {
    render(<MaintenanceNotice />);
    await saveSomething();

    await wait(59_000);
    expect(statusRequests).toBe(0);
    await wait(16_000);
    expect(statusRequests).toBe(1);

    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await wait(600_000);
    expect(statusRequests).toBe(1);

    visibility.mockRestore();
    await wait(75_000);
    expect(statusRequests).toBeGreaterThan(1);
  });

  test("appears when the server refuses a save or a comment sent over the socket", async () => {
    render(<MaintenanceNotice />);
    const socket = createSocket();
    socket.disconnect();

    act(() => socket.listeners("maintenance").forEach((listener) => listener()));

    expect(screen.getByRole("alert")).toBeTruthy();
  });

  test("ignores a 503 that is not about maintenance", async () => {
    refusal = { status: 503, data: { error: "Database is down" } };
    render(<MaintenanceNotice />);

    await saveSomething();

    expect(screen.queryByRole("alert")).toBeNull();
  });
});
