import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Integration helpers for the live API + Supabase project. The root `bun test`
 * command does not load apps/api/.env, so load it here when the caller has not
 * already injected the variables (for example via `bun --env-file=... test`).
 */
function loadApiEnv(): void {
  const path = join(import.meta.dir, '..', '..', '.env');
  let contents = '';
  try {
    contents = readFileSync(path, 'utf8');
  } catch {
    return;
  }

  for (const line of contents.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const [, name, rawValue] = match;
    if (!name || rawValue === undefined || process.env[name] !== undefined) continue;
    const value = rawValue.trim().replace(/^['"]|['"]$/g, '');
    process.env[name] = value;
  }
}

loadApiEnv();

export const apiBase = process.env.API_BASE_URL ?? 'http://localhost:8000';
export const supabaseUrl = process.env.SUPABASE_URL ?? '';
export const serviceKey = process.env.SUPABASE_SECRET_KEY ?? '';
export const anonKey = process.env.SUPABASE_ANON_KEY ?? '';
export const adminEmail =
  (process.env.ADMIN_BOOTSTRAP_EMAILS ?? '').split(',')[0]?.trim() ||
  'abdulahadsn5791@gmail.com';

export const integrationConfigured = Boolean(supabaseUrl && serviceKey && anonKey);

const adminHeaders = (): Record<string, string> => ({
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
});

export interface ApiResponse<T = any> {
  status: number;
  data: T;
}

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
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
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

export async function rest<T = any>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...adminHeaders(), ...((init.headers as Record<string, string>) ?? {}) },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`REST ${path} -> ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

export interface TestSession {
  token: string;
  refreshToken: string;
}

/** Email/password login is disabled, so use an admin-generated magic link. */
export async function signInSession(email: string): Promise<TestSession> {
  const response = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: adminHeaders(),
    body: JSON.stringify({
      type: 'magiclink',
      email,
      redirect_to: 'http://localhost:3000/auth/callback',
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`generate link -> ${response.status}: ${text}`);
  const actionLink = new URL(JSON.parse(text).action_link);
  const verify = await fetch(
    `${supabaseUrl}/auth/v1/verify?token=${encodeURIComponent(
      actionLink.searchParams.get('token') ?? '',
    )}&type=magiclink`,
    { redirect: 'manual' },
  );
  const location = verify.headers.get('location');
  if (!location) throw new Error(`verify link -> ${verify.status}: no redirect`);
  const params = new URLSearchParams(new URL(location, 'http://localhost:3000').hash.slice(1));
  const token = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (!token || !refreshToken) {
    throw new Error('verify redirect did not include a complete session');
  }
  return { token, refreshToken };
}

export async function signIn(email: string): Promise<string> {
  return (await signInSession(email)).token;
}

export async function createUser(input: {
  email: string;
  role: 'admin' | 'student';
  fullName: string;
  classId?: string;
  semesterId?: string;
}): Promise<{ id: string; token: string; refreshToken: string }> {
  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: adminHeaders(),
    body: JSON.stringify({
      email: input.email,
      password: `Test-${crypto.randomUUID()}-Aa!`,
      email_confirm: true,
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`create user -> ${response.status}: ${text}`);
  const created = JSON.parse(text);
  const id = (created.user ?? created).id as string;
  await rest(`profiles?id=eq.${id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      role: input.role,
      full_name: input.fullName,
      class_id: input.classId ?? null,
      semester_id: input.semesterId ?? null,
    }),
  });
  return { id, ...(await signInSession(input.email)) };
}

export async function deleteUser(id: string): Promise<void> {
  try {
    await rest(`profiles?id=eq.${id}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  } catch {
    // The auth delete below also removes the profile via trigger on some setups.
  }
  await fetch(`${supabaseUrl}/auth/v1/admin/users/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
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
