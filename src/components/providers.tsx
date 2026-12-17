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
import { loadCatalog, loadChapters, loadComicTypes } from "@/lib/api";
import type { Chapter, ComicTypeOption, Manga, PersonalState, ReadingEntry } from "@/lib/types";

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

interface CatalogContextValue {
  mangas: Manga[];
  comicTypes: ComicTypeOption[];
  comicTypesLoading: boolean;
  comicTypesError: string | null;
  retryComicTypes: () => void;
  loading: boolean;
  error: string | null;
  ready: boolean;
  retry: () => void;
  serverCatalog?: { data: Manga[]; error?: string };
}

interface PersonalContextValue {
  personal: PersonalState;
  updatePersonal: (update: (current: PersonalState) => PersonalState) => void;
  toggleFollow: (id: string) => void;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);
const PersonalContext = createContext<PersonalContextValue | null>(null);
const ToastContext = createContext<((message: string) => void) | null>(null);

export function AppProviders({
  children,
  initialCatalog,
  initialComicTypes,
}: {
  children: React.ReactNode;
  initialCatalog?: { data: Manga[]; error?: string };
  initialComicTypes?: { data: ComicTypeOption[]; error?: string };
}) {
  const [comicTypes, setComicTypes] = useState(initialComicTypes?.data ?? []);
  const [comicTypesLoading, setComicTypesLoading] = useState(!initialComicTypes);
  const [comicTypesError, setComicTypesError] = useState<string | null>(initialComicTypes?.error ?? null);
  const [typeAttempt, setTypeAttempt] = useState(0);
  const [mangas, setMangas] = useState<Manga[]>(initialCatalog?.data ?? []);
  const [loading, setLoading] = useState(!initialCatalog);
  const [error, setError] = useState<string | null>(initialCatalog?.error ?? null);
  const [attempt, setAttempt] = useState(0);
  const ready = useSyncExternalStore(subscribeHydration, () => true, () => false);

  useEffect(() => {
    if (initialComicTypes && typeAttempt === 0) return;
    let cancelled = false;
    loadComicTypes().then((result) => {
      if (cancelled) return;
      setComicTypes(result.data); setComicTypesError(result.error ?? null);
    }).catch(() => { if (!cancelled) setComicTypesError("Không thể tải loại truyện. Vui lòng thử lại."); })
      .finally(() => { if (!cancelled) setComicTypesLoading(false); });
    return () => { cancelled = true; };
  }, [initialComicTypes, typeAttempt]);

  useEffect(() => {
    if (initialCatalog && attempt === 0) return;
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
  }, [attempt, initialCatalog]);

  const retryComicTypes = useCallback(() => {
    setComicTypesLoading(true);
    setComicTypesError(null);
    setTypeAttempt((value) => value + 1);
  }, []);
  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setAttempt((value) => value + 1);
  }, []);
  const value = useMemo(() => ({
    mangas, comicTypes, comicTypesLoading, comicTypesError, retryComicTypes,
    loading, error, ready, retry, serverCatalog: initialCatalog,
  }), [mangas, comicTypes, comicTypesLoading, comicTypesError, retryComicTypes,
    loading, error, ready, retry, initialCatalog]);

  return (
    <CatalogContext.Provider value={value}>
      <Notifications>
        <PersonalProvider>{children}</PersonalProvider>
      </Notifications>
    </CatalogContext.Provider>
  );
}

function PersonalProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const snapshot = useSyncExternalStore(subscribe, readStorage, () => null);
  const personal = useMemo(() => parsePersonal(snapshot), [snapshot]);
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

  const value = useMemo(() => ({ personal, updatePersonal, toggleFollow }),
    [personal, updatePersonal, toggleFollow]);
  return <PersonalContext.Provider value={value}>{children}</PersonalContext.Provider>;
}

function Notifications({ children }: { children: React.ReactNode }) {
  const [notification, setNotification] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {notification && (
        <div className="toast" role="status">
          <Check size={18} />
          <span>{notification}</span>
          <button className="icon-button" title="Đóng thông báo" aria-label="Đóng thông báo"
            onClick={() => setNotification("")}><X size={16} /></button>
        </div>
      )}
    </ToastContext.Provider>
  );
}

const subscribeHydration = () => () => {};

export function useCatalog() {
  const context = useContext(CatalogContext);
  // Streamed consumers must hydrate with the catalog used for their server HTML.
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  return useMemo(() => {
    if (!context) throw new Error("AppProviders is required");
    return hydrated ? context : {
      ...context,
      mangas: context.serverCatalog?.data ?? [],
      loading: !context.serverCatalog,
      ready: false,
      error: context.serverCatalog?.error ?? null,
    };
  }, [context, hydrated]);
}

export function usePersonal() {
  const context = useContext(PersonalContext);
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  return useMemo(() => {
    if (!context) throw new Error("AppProviders is required");
    return hydrated ? context : { ...context, personal: initialPersonal };
  }, [context, hydrated]);
}

export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("AppProviders is required");
  return toast;
}

// Compatibility for consumers that need all three domains.
export function useApp() {
  return { ...useCatalog(), ...usePersonal(), toast: useToast() };
}

export function useChapters(mangaId: string, chapterId?: string, initial?: { data: Chapter[]; error?: string }) {
  const requestKey = `${mangaId}/${chapterId ?? ""}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(initial ? requestKey : null);
  const [chapters, setChapters] = useState<Chapter[]>(initial?.data ?? []);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(initial?.error ?? null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (initial && attempt === 0) return;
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
  }, [mangaId, chapterId, requestKey, attempt, initial]);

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
