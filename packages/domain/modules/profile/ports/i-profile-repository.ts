import type { emailType, Id, nameType, ProfileSnapshot, tokenType } from 'app-shared';
import type { Role } from 'app-shared/literals';
import { ROLES } from 'app-shared/literals';

export type { Role };
export { ROLES };

/** Tokens handed back after sign-in or refresh. */
export interface AuthSession {
  accessToken: tokenType;
  refreshToken: tokenType;
  expiresAt: number;
  user: {
    id: Id;
    email: emailType;
  };
}

export interface IProfileRepository {
  create(input: {
    id: Id;
    email: emailType;
    fullName: nameType;
    role: Role;
  }): Promise<ProfileSnapshot>;
  findById(id: Id): Promise<ProfileSnapshot | null>;
  findByEmail(email: emailType): Promise<ProfileSnapshot | null>;
  listStudents(): Promise<ProfileSnapshot[]>;
  listAll(): Promise<ProfileSnapshot[]>;
  /** Optional scoped read for pages that only need their own rows. */
  listByIds?(ids: Id[]): Promise<ProfileSnapshot[]>;
  updateRole(id: Id, role: Role): Promise<ProfileSnapshot | null>;
  /** Compare-and-set only while class_id is NULL. Returns false if already set. */
  setClassroomIfUnset(id: Id, semesterId: Id, classId: Id): Promise<boolean>;
  updateProfile(
    id: Id,
    patch: {
      fullName?: nameType;
      role?: Role;
      classId?: Id | null;
      semesterId?: Id | null;
    },
  ): Promise<ProfileSnapshot | null>;
  deleteById(id: Id): Promise<void>;
  /** Optional cleanup lookup: stored files owned by this user's submissions. */
  collectSubmissionStoragePaths?(studentId: Id): Promise<string[]>;
}

export interface IAuthProvider {
  refresh(refreshToken: tokenType): Promise<AuthSession>;
  verify(accessToken: tokenType): Promise<{ id: Id; email: string }>;
  signOut(accessToken: tokenType): Promise<void>;
}
