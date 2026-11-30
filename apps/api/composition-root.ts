import { ProfileRepository } from './modules/auth/infrastructure/profile.repository';
import { createAnalyticsModule } from './modules/analytics/analytics.module';
import { CatalogCategoryRepository } from './modules/analytics/infrastructure/catalog-category.repository';
import { createAttemptModule } from './modules/attempt/attempt.module';
import { createAuthModule } from './modules/auth/auth.module';
import { createCatalogModule } from './modules/catalog/catalog.module';
import { createQuizModule } from './modules/quiz/quiz.module';
import { createSettingsModule } from './modules/settings/settings.module';
import { isBootstrapAdmin } from './lib/env';
import { configureBlocklistChecker } from './lib/blocklist';
import { configureActorResolver } from './middleware/auth';

export async function createApplication() {
  const profiles = new ProfileRepository();

  const auth = createAuthModule({ profiles });
  const catalog = createCatalogModule();
  const quiz = createQuizModule({ catalog: catalog.appService });
  const attempt = createAttemptModule({
    questions: quiz.questions,
    quiz: quiz.appService,
    catalog: catalog.appService,
  });
  const analytics = createAnalyticsModule({
    profiles,
    attempts: attempt.attempts,
    // Attempt responses carry catalog topic ids; resolve their labels from the
    // live catalog instead of the legacy file bank.
    questions: new CatalogCategoryRepository(catalog.appService),
    catalog: catalog.appService,
  });
  const settings = createSettingsModule();

  // Refresh security settings at startup without failing the whole app when the
  // settings table is not yet present (fresh DB, migrations pending, or local
  // dev without seeded fixtures).
  const { appService: settingsAppService } = settings;
  try {
    await settingsAppService.refreshLax();
  } catch {
    // Ignore; startup will continue with env-derived defaults.
  }

  // Blocked users are denied on every authenticated route. The list lives in
  // public.blocked_users so it survives restarts without a profiles schema change.
  // Fail closed: an empty blocklist must never be treated as authoritative, or
  // a blocked user could keep minting/refreshing tokens until the next reload.
  try {
    await auth.blocklist.refresh();
  } catch (error) {
    console.error('[blocklist] initial refresh failed; refusing to start:', error);
    throw new Error(
      `[blocklist] initial refresh failed; refusing to start with an empty blocklist: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  configureBlocklistChecker((userId) => auth.blocklist.isBlocked(userId));

  configureActorResolver(async ({ userId, email }) => {
    const existing = await profiles.findById(userId);
    if (existing) {
      // OAuth sign-in creates the profile through the auth.users trigger before
      // this resolver runs, so apply bootstrap-admin promotion here as well.
      if (existing.role !== 'admin' && isBootstrapAdmin(existing.email)) {
        return (await profiles.updateRole(existing.id, 'admin')) ?? existing;
      }
      return existing;
    }
    if (!email) return null;

    try {
      return await profiles.create({
        id: userId,
        email,
        fullName: email.split('@')[0] ?? 'Student',
        role: isBootstrapAdmin(email) ? 'admin' : 'student',
      });
    } catch (error) {
      // A concurrent request may have inserted the profile already.
      const recheck = await profiles.findById(userId);
      if (recheck) return recheck;
      throw error;
    }
  });

  return {
    modules: { analytics, attempt, auth, catalog, quiz, settings },
  };
}

export type Application = Awaited<ReturnType<typeof createApplication>>;
