"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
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

  return <AuthContext.Provider value={{ user, loading, sessionError, retry: () => {
    setLoading(true);
    setAttempt((value) => value + 1);
  }, signIn, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider is required");
  return value;
}
