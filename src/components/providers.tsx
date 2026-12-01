"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Check, X } from "lucide-react";
import { loadCatalog, loadChapters } from "@/lib/api";
import type { Chapter, Manga, PersonalState, ReadingEntry } from "@/lib/types";

import {
  defaultReaderSettings,
  normalizeReaderSettings,
} from "@/lib/reader-settings";

const storageKey = "nexus-manga:personal:v1";
const initialPersonal: PersonalState = {
  following: [],
  completed: [],
  history: [],
  profile: { name: "manga_reader", bio: "Một chương mới, một hành trình mới." },
  settings: defaultReaderSettings,
};

function readStorage() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function parsePersonal(raw: string | null): PersonalState {
  if (!raw) return initialPersonal;
  try {
    const data = JSON.parse(raw);
    const ids = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.filter((id): id is string => typeof id === "string")
        : [];
    return {
      following: ids(data.following),
      completed: ids(data.completed),
      history: Array.isArray(data.history)
        ? data.history
            .filter((entry: unknown) => {
              if (!entry || typeof entry !== "object") return false;
              const e = entry as Record<string, unknown>;
              return (
                typeof e.mangaId === "string" &&
                typeof e.chapterId === "string" &&
                typeof e.number === "number" &&
                typeof e.progress === "number" &&
                typeof e.updatedAt === "string"
              );
            })
            .map((entry: ReadingEntry) => ({
              ...entry,
              page:
                Number.isInteger(entry.page) && Number(entry.page) > 0
                  ? entry.page
                  : undefined,
              mode:
                entry.mode === "book" || entry.mode === "scroll"
                  ? entry.mode
                  : undefined,
            }))
        : [],
      profile: {
        name:
          typeof data.profile?.name === "string"
            ? data.profile.name
            : initialPersonal.profile.name,
        bio:
          typeof data.profile?.bio === "string"
            ? data.profile.bio
            : initialPersonal.profile.bio,
      },
      settings: normalizeReaderSettings(data.settings),
    };
  } catch {
    return initialPersonal;
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("nexus-storage", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("nexus-storage", callback);
  };
}

interface AppContextValue {
  mangas: Manga[];
  loading: boolean;
  error: string | null;
  ready: boolean;
  retry: () => void;
  personal: PersonalState;
  updatePersonal: (update: (current: PersonalState) => PersonalState) => void;
  toggleFollow: (id: string) => void;
  toast: (message: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProviders({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mangas, setMangas] = useState<Manga[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notification, setNotification] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapshot = useSyncExternalStore(subscribe, readStorage, () => null);
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const personal = useMemo(() => parsePersonal(snapshot), [snapshot]);

  useEffect(() => {
    let cancelled = false;
    loadCatalog()
      .then((result) => {
        if (cancelled) return;
        setMangas(result.data);
        setError(result.error ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Không thể tải truyện. Vui lòng thử lại.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const toast = useCallback((message: string) => {
    setNotification(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotification(""), 3500);
  }, []);

  const updatePersonal = useCallback(
    (update: (current: PersonalState) => PersonalState) => {
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify(update(parsePersonal(readStorage()))),
        );
        window.dispatchEvent(new Event("nexus-storage"));
      } catch {
        toast("Không thể lưu dữ liệu trên trình duyệt này.");
      }
    },
    [toast],
  );

  const toggleFollow = useCallback(
    (id: string) => {
      updatePersonal((current) => {
        const exists = current.following.includes(id);
        return {
          ...current,
          following: exists
            ? current.following.filter((value) => value !== id)
            : [...current.following, id],
        };
      });
    },
    [updatePersonal],
  );

  return (
    <AppContext.Provider
      value={{
        mangas,
        loading,
        error,
        ready,
        retry: () => {
          setLoading(true);
          setError(null);
          setAttempt((value) => value + 1);
        },
        personal,
        updatePersonal,
        toggleFollow,
        toast,
      }}
    >
      {children}
      {notification && (
        <div className="toast" role="status">
          <Check size={18} />
          <span>{notification}</span>
          <button
            className="icon-button"
            title="Đóng thông báo"
            aria-label="Đóng thông báo"
            onClick={() => setNotification("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("AppProviders is required");
  return context;
}

export function useChapters(mangaId: string, chapterId?: string) {
  const requestKey = `${mangaId}/${chapterId ?? ""}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadChapters(mangaId, chapterId)
      .then((result) => {
        if (cancelled) return;
        setLoadedKey(requestKey);
        setChapters(result.data);
        setError(result.error ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedKey(requestKey);
          setError("Không thể tải danh sách chương.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mangaId, chapterId, requestKey, attempt]);

  return {
    chapters,
    loading: loading || loadedKey !== requestKey,
    error,
    retry: () => {
      setLoading(true);
      setError(null);
      setAttempt((value) => value + 1);
    },
  };
}
