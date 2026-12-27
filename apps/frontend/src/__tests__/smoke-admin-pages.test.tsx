import { describe, test, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "./_helpers/render";
import { adminApi } from "../api/admin";
import { AdminOverview } from "../pages/AdminDashboard";
import { AdminUsers } from "../pages/AdminUsers";
import { AdminSettings } from "../pages/AdminSettings";

vi.mock("@/api/auth", () => ({
  authApi: { getMe: vi.fn().mockResolvedValue({ id: "u1", name: "Admin", role: "admin" }) },
}));

vi.mock("@/api/admin", () => ({
  adminApi: {
    getMetrics: vi
      .fn()
      .mockResolvedValue({ metrics: { totalUsers: 0, totalDiagrams: 0, activeSessions: 0 } }),
    listUsers: vi.fn().mockResolvedValue({ users: [] }),
    getSettings: vi.fn().mockResolvedValue({ settings: {} }),
    getIntegrations: vi.fn().mockResolvedValue({ integrations: [] }),
    inviteUser: vi.fn(),
    updateUser: vi.fn(),
    deleteUser: vi.fn(),
    updateSettings: vi.fn(),
    updateIntegration: vi.fn(),
    listWebhooks: vi.fn().mockResolvedValue({ webhooks: [], events: [], encryptionEnabled: false }),
  },
}));

describe("admin pages — smoke (render without crashing)", () => {
  test("AdminOverview renders its heading", async () => {
    renderWithProviders(<AdminOverview onNavigate={() => {}} />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /admin dashboard/i })).toBeTruthy(),
    );
  });

  test("AdminUsers renders its heading", async () => {
    renderWithProviders(<AdminUsers />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /user management/i })).toBeTruthy(),
    );
  });

  test("AdminSettings renders once settings load", async () => {
    renderWithProviders(<AdminSettings />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /site settings/i })).toBeTruthy(),
    );
  });

  test("AdminSettings saves every text that it asks for", async () => {
    vi.mocked(adminApi.updateSettings).mockResolvedValue({} as never);
    renderWithProviders(<AdminSettings />);
    const name = await screen.findByLabelText<HTMLInputElement>("Instance Name");
    const inputs = [...name.form!.querySelectorAll<HTMLInputElement>("input")].filter(
      ({ type }) => type === "text" || type === "email",
    );
    for (const input of inputs.filter(({ value }) => value === "")) {
      fireEvent.change(input, { target: { value: "ana@example.com" + inputs.indexOf(input) } });
    }

    fireEvent.submit(name.form!);

    await waitFor(() => expect(adminApi.updateSettings).toHaveBeenCalled());
    const [sent] = vi.mocked(adminApi.updateSettings).mock.lastCall!;
    expect(Object.values(sent)).toEqual(expect.arrayContaining(inputs.map(({ value }) => value)));
  });
});
