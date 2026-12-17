"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { login, logout, restoreSession } from "@/lib/auth";
import type { AuthResult, AuthUser } from "@/lib/auth-types";

let restoring: Promise<AuthResult> | null = null;
function restore() {
  restoring ??= restoreSession().finally(() => { restoring = null; });
  return restoring;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  sessionError: string | null;
  retry: () => void;
  signIn: (email: string, password: string) => Promise<string | undefined>;
  signOut: () => Promise<string | undefined>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    restore().then((result) => {
      if (cancelled) return;
      setUser(result.user);
      setSessionError(result.error ?? null);
      setLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setSessionError("Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại.");
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [attempt]);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await login(email, password);
    if (!result.error) {
      setUser(result.user);
      setSessionError(null);
    }
    return result.error;
  }, []);
  const signOut = useCallback(async () => {
    const result = await logout();
    setUser(null);
    setSessionError(null);
    return result.error;
  }, []);

  const retry = useCallback(() => {
    setLoading(true);
    setAttempt((value) => value + 1);
  }, []);
  const value = useMemo(() => ({ user, loading, sessionError, retry, signIn, signOut }),
    [user, loading, sessionError, retry, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const subscribeHydration = () => () => {};

export function useAuth() {
  const value = useContext(AuthContext);
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  return useMemo(() => {
    if (!value) throw new Error("AuthProvider is required");
    // A streamed consumer can hydrate after session restoration has finished.
    // Its first render must still match the pending state in the server HTML.
    return hydrated ? value : { ...value, user: null, loading: true, sessionError: null };
  }, [value, hydrated]);
}
