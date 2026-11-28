export const ROLES = ['student', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export interface ProfileSnapshot {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  createdAt: string;
  /** Set after the student picks a class on first sign-in. */
  classId?: string | null;
  semesterId?: string | null;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: {
    id: string;
    email: string;
  };
}
