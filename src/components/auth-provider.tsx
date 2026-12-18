"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { login, logout, restoreSession } from "@/lib/auth";
import type { AuthUser } from "@/lib/auth-types";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  sessionError: string | null;
  retry: () => void;
  signIn: (email: string, password: string) => Promise<string | undefined>;
  signOut: () => Promise<string | undefined>;
}
const authChangeKey = "nexus-manga:auth-change";

function notifyOtherTabs() {
  // Only a change notification crosses tabs; credentials and account data stay private.
  try { localStorage.setItem(authChangeKey, crypto.randomUUID()); } catch { /* Storage can be disabled. */ }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const generation = useRef(0);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    ++generation.current;
    setLoading(true);
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    const onChange = (event: StorageEvent) => { if (event.key === authChangeKey) retry(); };
    const recheck = () => { ++generation.current; setAttempt((value) => value + 1); };
    const onVisible = () => { if (document.visibilityState === "visible") recheck(); };
    window.addEventListener("storage", onChange);
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [retry]);

  useEffect(() => {
    let cancelled = false;
    const current = generation.current;
    restoreSession().then((result) => {
      if (cancelled || current !== generation.current) return;
      setUser(result.user);
      setSessionError(result.error ?? null);
      setLoading(false);
    }).catch(() => {
      if (cancelled || current !== generation.current) return;
      setSessionError("Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại.");
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [attempt]);

  const signIn = useCallback(async (email: string, password: string) => {
    const current = ++generation.current;
    const result = await login(email, password);
    if (!result.error) notifyOtherTabs();
    if (current !== generation.current) { retry(); return result.error; }
    setLoading(false);
    if (!result.error) {
      setUser(result.user);
      setSessionError(null);
    }
    return result.error;
  }, [retry]);
  const signOut = useCallback(async () => {
    const current = ++generation.current;
    const result = await logout();
    notifyOtherTabs();
    if (current !== generation.current) { retry(); return result.error; }
    setLoading(false);
    setUser(null);
    setSessionError(null);
    return result.error;
  }, [retry]);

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
