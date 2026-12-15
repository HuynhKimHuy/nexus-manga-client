import type { ComicType, MangaStatus } from "./types";

export interface AdminGenre { id: string; name: string; slug: string; description: string | null }
export interface AdminManga {
  id: string; title: string; slug: string; author: string | null; artist: string | null;
  comicType: ComicType;
  status: MangaStatus; releaseYear: number | null; coverImage: string | null;
  description?: string | null;
  isFeatured: boolean; genres: AdminGenre[];
}
export interface AdminChapter { id: string; number: string; title: string | null; status: "draft" | "published" }
export interface AdminPage { pageNumber: number; url: string }
export interface AdminUser {
  id: string;
  email: string;
  role: string;
  status?: string;
  emailVerifiedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}
export interface AdminUserProfile {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  createdAt?: string;
  updatedAt?: string;
}
export interface AdminUserDetail { account: AdminUser; profile: AdminUserProfile | null; profileUnavailable: boolean }
export interface AdminUserDirectory {
  users: AdminUser[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
export interface AdminFailure { error: string; code?: string; status?: number; requestId?: string; uncertain?: boolean }
export type AdminResult<T> = { data: T; error?: never; warning?: string } | (AdminFailure & { data?: never; warning?: never });
