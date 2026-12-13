import { configureBlocklistChecker } from './lib/blocklist';
import { isBootstrapAdmin } from './lib/env';
import { configureAgentAuth } from './middleware/agent-auth';
import { configureActorResolver } from './middleware/auth';
import { configureGuestClassResolver } from './middleware/class-access';
import { createAgentBridgeModule } from './modules/agent-bridge/agent-bridge.module';
import { createAnalyticsModule } from './modules/analytics/analytics.module';
import { CatalogCategoryRepository } from './modules/analytics/infrastructure/catalog-category.repository';
import { createAttemptModule } from './modules/attempt/attempt.module';
import { createAuthModule } from './modules/auth/auth.module';
import { ProfileRepository } from './modules/auth/infrastructure/profile.repository';
import { createCatalogModule } from './modules/catalog/catalog.module';
import { createEnrollmentModule } from './modules/enrollment/enrollment.module';
import { createQuizModule } from './modules/quiz/quiz.module';
import { createSettingsModule } from './modules/settings/settings.module';
import { createSubmissionModule } from './modules/submissions/submissions.module';

export async function createApplication() {
  const profiles = new ProfileRepository();

  const auth = createAuthModule({ profiles });
  const catalog = createCatalogModule({ profiles });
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
  // Paper submissions reuse the catalog service for assignment access rules
  // (class, targeting, deadline, password) and the same content storage.
  const submissions = createSubmissionModule({ catalog: catalog.appService });
  // Agent layer: the bridge injects only the catalog services it is allowed to
  // touch (importBulk / createLinkContent), never repositories or the db pool.
  const agentBridge = createAgentBridgeModule({ catalog: catalog.appService });
  const enrollment = createEnrollmentModule({
    // Signed-in students use the same admin-issued code to bind their profile
    // to the class; setClassroom keeps the one-time-choice and active-class checks.
    enrollStudent: (input) =>
      catalog.appService.setClassroom(input.userId, input.semesterId, input.classId),
  });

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

  // Guest class access is validated by the enrollment service on every
  // class-scoped read; the middleware never trusts a client-supplied class id.
  configureGuestClassResolver(async (code) => {
    try {
      const access = await enrollment.appService.resolveGuestAccess(code);
      return {
        enrollmentCodeId: access.enrollmentCodeId,
        classId: access.class.id,
        semesterId: access.class.semesterId,
      };
    } catch {
      return null;
    }
  });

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

  // Per-user agent tokens resolve to the same profile rules as cookie sessions
  // (role, blocklist, domain), so a token can never outlive a blocked account.
  configureAgentAuth({
    findTokenByHash: (hash) => agentBridge.repository.tokens.findByHash(hash),
    findProfile: (userId) => profiles.findById(userId),
  });

  // Non-blocking: a missing or unreachable agent server leaves the API serving.
  agentBridge.start();

  return {
    modules: {
      analytics,
      agentBridge,
      attempt,
      auth,
      catalog,
      enrollment,
      quiz,
      settings,
      submissions,
    },
  };
}

export type Application = Awaited<ReturnType<typeof createApplication>>;
