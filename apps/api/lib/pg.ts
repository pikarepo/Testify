import { Pool } from 'pg';
import { env } from './env';

let pool: Pool | null = null;

/**
 * One process-wide pool. Better Auth and the repositories will share it so the
 * API does not open a second connection set for auth.
 */
export function getPool(): Pool {
  if (pool) return pool;
  if (!env.databaseUrl) {
    throw new Error('DATABASE_URL is required for Postgres access.');
  }

  pool = new Pool({
    connectionString: env.databaseUrl,
    max: env.databasePoolMax,
  });
  pool.on('error', (error) => {
    console.error('[pg] idle client error:', error);
  });
  return pool;
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}
