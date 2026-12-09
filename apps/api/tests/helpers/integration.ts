/**
 * Live integration helpers for the self-hosted stack: Postgres directly for
 * fixtures/assertions, Better Auth's test-utils plugin for sessions, and
 * httpOnly cookies for API calls. No Supabase project is involved.
 *
 * The suite is opt-in: it only runs when DATABASE_URL is in the process env and
 * the API answers /health. Load the same env the API uses, for example
 * `bun --env-file=.env.local test apps/api/tests/api-security.integration.test.ts`.
 */

export const apiBase = process.env.API_BASE_URL ?? 'http://localhost:8000';
export const adminEmail =
  (process.env.ADMIN_BOOTSTRAP_EMAILS ?? '').split(',')[0]?.trim() || 'admin@testify.local';

export const integrationConfigured = Boolean(process.env.DATABASE_URL);

export interface ApiResponse<T = any> {
  status: number;
  data: T;
}

/**
 * `token` is a Cooki e header produced by `signIn`/`createUser`; the old bearer
 * transport is gone.
 */
export async function apiCall<T = any>(
  path: string,
  options: {
    token?: string;
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<ApiResponse<T>> {
  const response = await fetch(`${apiBase}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      // Better Auth's CSRF guard trusts configured origins; browsers always
      // send Origin on POST, so tests must too.
      Origin: process.env.APP_URL ?? 'http://localhost:3000',
      ...(options.token ? { Cookie: options.token } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: response.status, data };
}

interface TestCookie {
  name: string;
  value: string;
}

interface TestHelpers {
  createUser(overrides?: Record<string, unknown>): Record<string, unknown>;
  saveUser(user: Record<string, unknown>): Promise<Record<string, unknown>>;
  deleteUser(userId: string): Promise<void>;
  login(input: { userId: string }): Promise<{ cookies: TestCookie[] }>;
}

async function testHelpers(): Promise<TestHelpers> {
  // Imported lazily so the env file above is loaded before `lib/env` runs.
  const { getAuth } = await import('../../modules/auth/infrastructure/better-auth.provider');
  const context = (await getAuth().$context) as unknown as { test: TestHelpers };
  if (!context.test) {
    throw new Error(
      'Better Auth test-utils is unavailable. Run tests with NODE_ENV=test so the plugin is enabled.',
    );
  }
  return context.test;
}

function cookieHeader(cookies: TestCookie[]): string {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

export async function dbQuery<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const { getPool } = await import('../../lib/pg');
  const result = await getPool().query(text, params);
  return result.rows as T[];
}

export async function dbExec(text: string, params: unknown[] = []): Promise<number> {
  const { getPool } = await import('../../lib/pg');
  const result = await getPool().query(text, params);
  return result.rowCount ?? 0;
}

async function findUserId(email: string): Promise<string | null> {
  const rows = await dbQuery<{ id: string }>(
    'select id::text from public."user" where email = $1',
    [email],
  );
  return rows[0]?.id ?? null;
}

/** Cookie header for an existing Better Auth user, preserving the UUID. */
export async function signIn(email: string): Promise<string> {
  const userId = await findUserId(email);
  if (!userId) {
    throw new Error(`No Better Auth user exists for ${email}; seed the admin profile first.`);
  }
  const test = await testHelpers();
  const login = await test.login({ userId });
  return cookieHeader(login.cookies);
}

export interface TestUser {
  id: string;
  token: string;
}

export async function createUser(input: {
  email: string;
  role: 'admin' | 'student';
  fullName: string;
  classId?: string;
  semesterId?: string;
}): Promise<TestUser> {
  const test = await testHelpers();
  const draft = test.createUser({
    email: input.email,
    name: input.fullName,
    emailVerified: true,
  });
  const user = await test.saveUser(draft);
  const id = user.id as string;

  // The middleware resolves this row; its id must equal the Better Auth user id.
  await dbExec(
    `insert into public.profiles (id, email, full_name, role, class_id, semester_id)
     values ($1::uuid, $2, $3, $4, $5::uuid, $6::uuid)
     on conflict (id) do update
       set email = excluded.email,
           full_name = excluded.full_name,
           role = excluded.role,
           class_id = excluded.class_id,
           semester_id = excluded.semester_id`,
    [id, input.email, input.fullName, input.role, input.classId ?? null, input.semesterId ?? null],
  );

  const login = await test.login({ userId: id });
  return { id, token: cookieHeader(login.cookies) };
}

export async function deleteUser(id: string): Promise<void> {
  await dbExec('delete from public.profiles where id = $1::uuid', [id]).catch(() => 0);
  const test = await testHelpers();
  await test.deleteUser(id).catch(() => {});
}

export async function apiHealthy(): Promise<boolean> {
  try {
    const response = await fetch(`${apiBase}/health`, { signal: AbortSignal.timeout(5_000) });
    return response.ok;
  } catch {
    return false;
  }
}

export function percentile(samples: number[], fraction: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1);
  return sorted[index] ?? 0;
}

export function unwrap<T>(response: ApiResponse): T {
  if (response.data?.success && 'data' in response.data) return response.data.data as T;
  return response.data as T;
}
