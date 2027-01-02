import axios from "axios";
import { isMaintenance } from "@/lib/api-error";

export const api = axios.create({
  baseURL: import.meta.env?.VITE_API_URL ?? "",
  withCredentials: true,
});

const PAGE_USER = "X-Page-User";
let pageUserId: string | null = null;

/** The cookie is the browser's, so each write also says who the page belongs to. */
export function setPageUser(userId: string | null): void {
  pageUserId = userId;
}

/** For what can still be on its way when somebody else signs in on this page. */
export const sentBy = (userId: string | null | undefined) =>
  userId ? { headers: { [PAGE_USER]: userId } } : {};

/** For a read whose answer nobody else may see, because a read does not say it by itself. */
export const sentByPageUser = () => sentBy(pageUserId);

api.interceptors.request.use((config) => {
  if (pageUserId && config.method !== "get" && !config.headers.has(PAGE_USER)) {
    config.headers.set(PAGE_USER, pageUserId);
  }
  return config;
});

export const isOtherPerson = (error: unknown): boolean =>
  (error as { response?: { data?: { reason?: string } } }).response?.data?.reason ===
  "other-person";

type OtherPersonListener = (refusedUserId: string) => void;
const otherPersonListeners = new Set<OtherPersonListener>();

/** A write of `refusedUserId` was refused, because this browser has somebody else's session. */
export function onOtherPerson(listener: OtherPersonListener): () => void {
  otherPersonListeners.add(listener);
  return () => {
    otherPersonListeners.delete(listener);
  };
}

type UnauthorizedListener = () => void;

const unauthorizedListeners = new Set<UnauthorizedListener>();

/** Only ProtectedLayout subscribes, so a 401 on a public page is left to that page to handle. */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

const maintenanceListeners = new Set<() => void>();

/** Called for each thing that the server refuses because of maintenance mode. */
export function onMaintenance(listener: () => void): () => void {
  maintenanceListeners.add(listener);
  return () => {
    maintenanceListeners.delete(listener);
  };
}

export function reportMaintenance(): void {
  maintenanceListeners.forEach((listener) => listener());
}

// Auto-unwrap response data
api.interceptors.response.use((response) => response.data);

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 403 && err.response?.data?.error === "setup_required") {
      if (!globalThis.location.pathname.startsWith("/setup")) {
        globalThis.location.href = "/setup";
      }
      return Promise.reject(err);
    }
    if (isMaintenance(err)) reportMaintenance();
    if (isOtherPerson(err)) {
      const refused = String(err.config?.headers?.get(PAGE_USER));
      otherPersonListeners.forEach((listener) => listener(refused));
    }
    if (err.response?.status === 401) {
      unauthorizedListeners.forEach((listener) => listener());
    }
    return Promise.reject(err);
  },
);
