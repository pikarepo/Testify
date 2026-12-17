import type { IProfileRepository, ProfileSnapshot, Role } from 'app-domain';
import { BadRequestError, NotFoundError } from 'app-domain';
import type { Id } from 'app-shared';
import { isBootstrapAdmin } from '../../../lib/env';
import { contentStorage } from '../../catalog/infrastructure/storage/local-content-storage';

export class AuthAppService {
  constructor(private readonly profiles: IProfileRepository) {}

  getMe(profile: ProfileSnapshot): ProfileSnapshot {
    return profile;
  }

  getProfile(id: Id): Promise<ProfileSnapshot | null> {
    return this.profiles.findById(id);
  }

  getProfileById(id: Id): Promise<ProfileSnapshot | null> {
    return this.profiles.findById(id);
  }

  /**
   * Profile for a verified session, creating it when missing. Mirrors the
   * actor resolver in composition-root: the DB trigger normally creates the
   * profile on Better Auth user insert, but when that migration has not run
   * (or a race beats it) the mobile exchange must not 401 a valid Google
   * sign-in — that was the "log in, crash back to login, log in again" loop.
   */
  async ensureProfile(userId: Id, email: string): Promise<ProfileSnapshot | null> {
    const existing = await this.profiles.findById(userId);
    if (existing) {
      if (existing.role !== 'admin' && isBootstrapAdmin(existing.email)) {
        return (await this.profiles.updateRole(existing.id, 'admin')) ?? existing;
      }
      return existing;
    }
    if (!email) return null;
    try {
      return await this.profiles.create({
        id: userId,
        email,
        fullName: email.split('@')[0] ?? 'Student',
        role: isBootstrapAdmin(email) ? 'admin' : 'student',
      });
    } catch {
      // Concurrent insert (trigger or another request) won the race.
      return this.profiles.findById(userId);
    }
  }

  listUsers(): Promise<ProfileSnapshot[]> {
    return this.profiles.listAll();
  }

  async updateProfile(
    actorId: Id,
    targetId: Id,
    patch: {
      fullName?: string;
      role?: Role;
      classId?: Id | null;
      semesterId?: Id | null;
    },
  ): Promise<ProfileSnapshot> {
    const target = await this.profiles.findById(targetId);
    if (!target) throw new NotFoundError('User profile not found.');
    this.assertRoleChangeAllowed(actorId, targetId, target.email, patch.role);
    const updated = await this.profiles.updateProfile(targetId, patch);
    if (!updated) throw new NotFoundError('User profile not found.');
    return updated;
  }

  async setRole(actorId: Id, targetId: Id, role: Role): Promise<ProfileSnapshot> {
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

  /** Guard against self-demotion and demoting bootstrap admins. */
  private assertRoleChangeAllowed(
    actorId: Id,
    targetId: Id,
    targetEmail: string,
    nextRole: Role | undefined,
  ): void {
    if (!nextRole) return;
    if (actorId === targetId && nextRole !== 'admin') {
      throw new BadRequestError('You cannot remove your own administrator role.');
    }
    if (nextRole === 'student' && isBootstrapAdmin(targetEmail)) {
      throw new BadRequestError('A bootstrap administrator cannot be demoted.');
    }
  }

  async deleteUser(actorId: Id, targetId: Id): Promise<void> {
    if (actorId === targetId) throw new BadRequestError('You cannot delete your own account.');
    const target = await this.profiles.findById(targetId);
    if (!target) throw new NotFoundError('User profile not found.');
    if (isBootstrapAdmin(target.email))
      throw new BadRequestError('A bootstrap administrator cannot be deleted.');
    const collectPaths = this.profiles.collectSubmissionStoragePaths;
    const storagePaths = collectPaths ? await collectPaths.call(this.profiles, targetId) : [];
    await this.profiles.deleteById(targetId);
    const uniquePaths = [...new Set(storagePaths)];
    await Promise.all(uniquePaths.map((path) => contentStorage.remove(path)));
  }
}
