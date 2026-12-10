import { beforeAll, describe, expect, mock, test } from 'bun:test';
import { Hono } from 'hono';

/**
 * Offline regression test for native (mobile) Google sign-in.
 *
 * The app opens `GET /api/auth/google?callbackURL=goquiz://...` in a system
 * browser tab. That tab often carries a stale session cookie but no
 * `Origin`/`Referer` (or an opaque `Origin: null`). The controller forwards
 * into Better Auth's `POST /api/auth/sign-in/social`; Better Auth runs its
 * origin/CSRF check whenever a Cookie header is present and used to reject
 * the request with "Missing or null Origin" before Google was ever reached.
 */

// `lib/env` snapshots process.env into a module-level `env` object at import
// time, BEFORE this file runs (any earlier import in the same `bun test`
// process freezes it with empty Google credentials). Patch that object
// directly after importing it — `env` is a mutable plain object, unlike the
// ESM namespace bindings mock() cannot reassign.
const { env } = await import('../lib/env');
env.googleClientId = 'test-google-client-id';
env.googleClientSecret = 'test-google-client-secret';
env.betterAuthSecret = 'test-secret';
env.betterAuthUrl = 'http://localhost:8000';

let seenRequest: Request | null = null;

// Swap Better Auth for a capturing stub before the controller is imported;
// its module imports the real provider (which would need a database).
mock.module('../modules/auth/infrastructure/better-auth.provider', () => ({
  auth: {
    handler: async (request: Request) => {
      seenRequest = request;
      return Response.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' });
    },
  },
  authPort: { getSessionByToken: async () => null },
}));

type ControllerModule = typeof import('../modules/auth/presentation/auth.controller');
let controllerModule: ControllerModule;
let googleHandler: never;

beforeAll(async () => {
  controllerModule = await import('../modules/auth/presentation/auth.controller');
  const controller = new controllerModule.AuthController({} as never, {} as never);
  googleHandler = controller.google as never;
});

function googleApp(): Hono {
  const app = new Hono();
  app.get('/api/auth/google', googleHandler);
  return app;
}

describe('mobile Google sign-in origin handoff (offline)', () => {
  test('does not forward the browser cookie (no Origin) into the internal sign-in call', async () => {
    seenRequest = null;
    const response = await googleApp().request(
      'http://localhost:8000/api/auth/google?callbackURL=goquiz%3A%2F%2Fauth%2Fcallback',
      // Exactly what a Chrome Custom Tab sends after a previous sign-in:
      // a session cookie, but no Origin/Referer on a top-level GET.
      { headers: { Cookie: 'better-auth.session_token=stale.sig' } },
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toContain('accounts.google.com');
    expect(seenRequest).not.toBeNull();

    // The stale cookie must never reach Better Auth's origin check ...
    expect((seenRequest as unknown as Request).headers.get('cookie')).toBeNull();
    // ... and instead we present our own trusted origin, so the check
    // passes instead of failing with "Missing or null Origin".
    expect((seenRequest as unknown as Request).headers.get('origin')).toBe(
      'http://localhost:8000',
    );
    expect((seenRequest as unknown as Request).headers.get('content-type')).toContain(
      'application/json',
    );
  });

  test('drops an opaque "null" Origin sent by the browser tab', async () => {
    seenRequest = null;
    const response = await googleApp().request(
      'http://localhost:8000/api/auth/google?callbackURL=goquiz%3A%2F%2Fauth%2Fcallback',
      { headers: { Origin: 'null', Cookie: 'better-auth.session_token=stale.sig' } },
    );

    expect(response.status).toBe(302);
    expect((seenRequest as unknown as Request).headers.get('origin')).toBe(
      'http://localhost:8000',
    );
    expect((seenRequest as unknown as Request).headers.get('cookie')).toBeNull();
  });

  test('still passes the validated native callback URL through unchanged', async () => {
    seenRequest = null;
    const response = await googleApp().request(
      'http://localhost:8000/api/auth/google?callbackURL=goquiz%3A%2F%2Fauth%2Fcallback',
      { headers: { Cookie: 'better-auth.session_token=stale.sig' } },
    );

    expect(response.status).toBe(302);
    const body = (await (seenRequest as unknown as Request).json()) as {
      provider: string;
      callbackURL: string;
      errorCallbackURL: string;
    };
    expect(body.provider).toBe('google');
    expect(body.callbackURL).toBe('goquiz://auth/callback');
    expect(body.errorCallbackURL).toBe('goquiz://auth/callback?auth=error');
  });
});
