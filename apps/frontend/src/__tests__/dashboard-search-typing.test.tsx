import { test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/components/Toast";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import { Dashboard } from "@/pages/Dashboard";
import { authApi } from "@/api/auth";
import { diagramsApi } from "@/api/diagrams";
import { foldersApi } from "@/api/folders";
import { tagsApi } from "@/api/tags";
import { workspacesApi } from "@/api/workspaces";

// The real router commits a navigation late. MemoryRouter and act() hide that, so neither is here.
const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const field = () => screen.getByRole<HTMLInputElement>("searchbox");
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;

function type(text: string) {
  setValue.call(field(), text);
  field().dispatchEvent(new Event("input", { bubbles: true }));
}

function pressEnter() {
  field().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

async function openDashboard(url: string) {
  window.history.replaceState(null, "", url);
  render(
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <ConfirmProvider>
              <Dashboard />
            </ConfirmProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>,
  );
  await screen.findByRole("searchbox");
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
  await settle();
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.setItem("drawhaus_workspace", "p");
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me", name: "Me", role: "user" } as never);
  vi.spyOn(workspacesApi, "list").mockResolvedValue({
    workspaces: [{ id: "p", name: "Personal", isPersonal: true, ownerId: "me" }],
  } as never);
  vi.spyOn(foldersApi, "list").mockResolvedValue({ folders: [] } as never);
  vi.spyOn(tagsApi, "list").mockResolvedValue({ tags: [] });
  vi.spyOn(diagramsApi, "list").mockResolvedValue({ diagrams: [] } as never);
  vi.spyOn(diagramsApi, "search").mockResolvedValue({ diagrams: [] } as never);
});

afterEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("keeps what is typed right after emptying the field", async () => {
  await openDashboard("/?q=push");
  type("");
  await Promise.resolve();
  type("n");
  await settle();
  expect(window.location.search).toBe("");
  expect(field().value).toBe("n");
});

test("keeps what is typed right after sending a search", async () => {
  await openDashboard("/");
  type("foo");
  await settle();
  pressEnter();
  await Promise.resolve();
  type("foo bar");
  await settle();
  expect(window.location.search).toBe("?q=foo");
  expect(field().value).toBe("foo bar");
});

test("emptying the field right after sending a search ends that search", async () => {
  await openDashboard("/");
  type("foo");
  await settle();
  pressEnter();
  await Promise.resolve();
  type("");
  await settle();
  expect(window.location.search).toBe("");
  expect(field().value).toBe("");
});

test("a change of view right after sending a search still empties the field", async () => {
  await openDashboard("/");
  type("foo");
  await settle();
  pressEnter();
  await Promise.resolve();
  screen.getByText("Starred", { selector: "nav span" }).click();
  await settle();
  expect(window.location.search).toBe("?view=starred");
  expect(field().value).toBe("");
});

test("still follows the URL after a search sent from the field", async () => {
  await openDashboard("/?q=push");
  type("other");
  await settle();
  pressEnter();
  await settle();
  window.history.back();
  await settle();
  expect(field().value).toBe("push");
  screen.getByText("Starred", { selector: "nav span" }).click();
  await settle();
  expect(field().value).toBe("");
});
