import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { authApi } from "@/api/auth";
import { setPageUser } from "@/api/client";
import { BoardFiles } from "@/lib/board-files";
import { forgetCopies, forgetPerson, welcomePerson } from "@/lib/unsaved-copy";

interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  avatarUrl: string | null;
  hasPassword: boolean;
  linkedProviders: string[];
  githubUsername: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  /** Rejects when the session is still open. The unsaved copies are deleted in both cases. */
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function isSessionOver(): Promise<boolean> {
  try {
    await authApi.getMe();
    return false;
  } catch (error) {
    return (error as { response?: { status?: number } }).response?.status === 401;
  }
}

export function AuthProvider({ children }: { readonly children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const me = await authApi.getMe();
      welcomePerson(me.id);
      setPageUser(me.id);
      setUser(me);
    } catch {
      setPageUser(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      await authApi.login(email, password);
      await refreshUser();
    },
    [refreshUser],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      await authApi.register(name, email, password);
      await refreshUser();
    },
    [refreshUser],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (error) {
      if (user) forgetCopies(user.id);
      // The answer can get lost after the server closed the session.
      if (!(await isSessionOver())) throw error;
    }
    // Before the board closes, because closing keeps what is unsaved.
    if (user) {
      forgetPerson(user.id);
      BoardFiles.stopAllOf(user.id);
    }
    setPageUser(null);
    setUser(null);
  }, [user]);

  const contextValue = useMemo(
    () => ({ user, loading, login, register, logout, refreshUser }),
    [user, loading, login, register, logout, refreshUser],
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
