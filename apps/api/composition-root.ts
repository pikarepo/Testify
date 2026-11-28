import { ProfileRepository } from './modules/auth/infrastructure/profile.repository';
import { createAnalyticsModule } from './modules/analytics/analytics.module';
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
    questions: quiz.questions,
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
  // app_settings so it survives restarts without a profiles schema change.
  try {
    await auth.blocklist.refresh();
  } catch (error) {
    console.warn('[blocklist] could not load blocked users:', error);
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
