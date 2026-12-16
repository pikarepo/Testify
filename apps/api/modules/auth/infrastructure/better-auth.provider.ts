import { betterAuth } from 'better-auth';
import { testUtils } from 'better-auth/plugins';
import { env } from '../../../lib/env';
import { getPool } from '../../../lib/pg';
import type { AuthPort } from '../application/ports/AuthPort';

let instance: ReturnType<typeof buildAuth> | null = null;

function buildAuth() {
  const baseURL = env.betterAuthUrl || 'http://localhost:8000';
  // `goquiz://*` trusts the Expo app deep link as a callbackURL, which lets
  // native Google sign-in return into the app while the session cookie stays
  // in the browser jar.
  const trustedOrigins = [
    ...new Set(
      [
        baseURL,
        env.appUrl,
        ...env.corsOrigins,
        'goquiz://*',
        ...(env.nodeEnv !== 'production' ? ['exp://*'] : []),
      ].filter(Boolean),
    ),
  ];

  return betterAuth({
    database: getPool(),
    baseURL,
    basePath: '/api/auth',
    secret: env.betterAuthSecret,
    trustedOrigins,
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: env.googleClientId,
        clientSecret: env.googleClientSecret,
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      database: { generateId: 'uuid' },
      useSecureCookies: env.nodeEnv === 'production',
      defaultCookieAttributes: {
        httpOnly: true,
        secure: env.nodeEnv === 'production',
        sameSite: 'lax',
        path: '/',
      },
    },
    // Test-only helpers create a real session without exposing an HTTP provider.
    plugins: env.nodeEnv === 'test' ? [testUtils()] : [],
  });
}

/** Lazy so importing a route in a unit test does not require DATABASE_URL. */
export function getAuth(): ReturnType<typeof buildAuth> {
  if (!instance) instance = buildAuth();
  return instance;
}

export const auth = new Proxy({} as ReturnType<typeof buildAuth>, {
  get(_target, property) {
    const current = getAuth();
    const value = Reflect.get(current, property, current);
    return typeof value === 'function' ? value.bind(current) : value;
  },
});

export const authPort: AuthPort = {
  async revokeSession(token: string): Promise<void> {
    if (!token) return;
    const pool = getPool();
    await pool.query('delete from session where token = $1', [token]);
  },

  async getSession(headers) {
    const result = await getAuth().api.getSession({ headers });
    if (!result) return null;
    return {
      userId: result.user.id,
      email: result.user.email,
      token: result.session.token,
    };
  },

  async getSessionByToken(token) {
    if (!token) return null;
    const pool = getPool();
    const result = await pool.query(
      `select s.token, s."userId" as user_id, u.email
       from session s
       join "user" u on u.id = s."userId"
       where s.token = $1 and s."expiresAt" > now()
       limit 1`,
      [token],
    );
    const row = result.rows[0] as { token: string; user_id: string; email: string } | undefined;
    if (!row) return null;
    return { userId: row.user_id, email: row.email, token: row.token };
  },
};
