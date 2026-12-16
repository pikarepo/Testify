import type { Id } from 'app-shared';
export interface AuthSessionView {
  userId: Id;
  email: string;
  /** Better Auth session token. Used only for the existing context shape. */
  token: string;
}

export interface AuthPort {
  getSession(headers: Headers): Promise<AuthSessionView | null>;
  getSessionByToken?(token: string): Promise<AuthSessionView | null>;
  revokeSession?(token: string): Promise<void>;
}
