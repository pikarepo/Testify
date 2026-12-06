import type { AuthSession, ProfileSnapshot, Role } from '../profile.types';

export interface IProfileRepository {
  create(input: {
    id: string;
    email: string;
    fullName: string;
    role: Role;
  }): Promise<ProfileSnapshot>;
  findById(id: string): Promise<ProfileSnapshot | null>;
  findByEmail(email: string): Promise<ProfileSnapshot | null>;
  listStudents(): Promise<ProfileSnapshot[]>;
  listAll(): Promise<ProfileSnapshot[]>;
  updateRole(id: string, role: Role): Promise<ProfileSnapshot | null>;
  /** Compare-and-set only while class_id is NULL. Returns false if already set. */
  setClassroomIfUnset(id: string, semesterId: string, classId: string): Promise<boolean>;
  updateProfile(
    id: string,
    patch: {
      fullName?: string;
      role?: Role;
      classId?: string | null;
      semesterId?: string | null;
    },
  ): Promise<ProfileSnapshot | null>;
  deleteById(id: string): Promise<void>;
}

export interface IAuthProvider {
  refresh(refreshToken: string): Promise<AuthSession>;
  verify(accessToken: string): Promise<{ id: string; email: string }>;
  signOut(accessToken: string): Promise<void>;
}
