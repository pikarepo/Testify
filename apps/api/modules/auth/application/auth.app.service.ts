import {
  BadRequestError,
  NotFoundError,
  type AuthSession,
  type IAuthProvider,
  type IProfileRepository,
  type ProfileSnapshot,
  type Role,
} from 'app-domain';
import { isBootstrapAdmin } from '../../../lib/env';

export class AuthAppService {
  constructor(
    private readonly auth: IAuthProvider,
    private readonly profiles: IProfileRepository,
  ) {}

  async refresh(refreshToken: string): Promise<AuthSession> {
    return this.auth.refresh(refreshToken);
  }

  async signOut(accessToken: string): Promise<void> {
    await this.auth.signOut(accessToken);
  }

  getMe(profile: ProfileSnapshot): ProfileSnapshot {
    return profile;
  }

  getProfile(id: string): Promise<ProfileSnapshot | null> {
    return this.profiles.findById(id);
  }

  listUsers(): Promise<ProfileSnapshot[]> {
    return this.profiles.listAll();
  }

  async updateProfile(
    actorId: string,
    targetId: string,
    patch: {
      fullName?: string;
      role?: Role;
      classId?: string | null;
      semesterId?: string | null;
    },
  ): Promise<ProfileSnapshot> {
    const target = await this.profiles.findById(targetId);
    if (!target) throw new NotFoundError('User profile not found.');
    if (actorId === targetId && patch.role && patch.role !== 'admin') {
      throw new BadRequestError('You cannot remove your own administrator role.');
    }
    if (patch.role === 'student' && isBootstrapAdmin(target.email)) {
      throw new BadRequestError('A bootstrap administrator cannot be demoted.');
    }
    const updated = await this.profiles.updateProfile(targetId, patch);
    if (!updated) throw new NotFoundError('User profile not found.');
    return updated;
  }

  async setRole(actorId: string, targetId: string, role: Role): Promise<ProfileSnapshot> {
    if (actorId === targetId && role !== 'admin') {
      throw new BadRequestError('You cannot remove your own administrator role.');
    }
    const target = await this.profiles.findById(targetId);
    if (!target) throw new NotFoundError('User profile not found.');
    if (role === 'student' && isBootstrapAdmin(target.email)) {
      throw new BadRequestError('A bootstrap administrator cannot be demoted.');
    }
    const updated = await this.profiles.updateRole(targetId, role);
    if (!updated) throw new NotFoundError('User profile not found.');
    return updated;
  }

  async deleteUser(actorId: string, targetId: string): Promise<void> {
    if (actorId === targetId) throw new BadRequestError('You cannot delete your own account.');
    const target = await this.profiles.findById(targetId);
    if (!target) throw new NotFoundError('User profile not found.');
    if (isBootstrapAdmin(target.email)) throw new BadRequestError('A bootstrap administrator cannot be deleted.');
    await this.profiles.deleteById(targetId);
  }
}
