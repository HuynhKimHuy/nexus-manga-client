export interface AuthUser {
  id: string;
  email: string;
  role: string;
}

export type AuthResult = { user: AuthUser | null; error?: string; status?: number };
