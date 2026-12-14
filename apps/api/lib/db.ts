import type { PoolClient, QueryResultRow } from 'pg';
import { toDatabaseError } from './db-errors';
import { getPool } from './pg';

/** Run a statement and return every row. Errors become safe AppErrors. */
export async function query<T extends QueryResultRow>(
  text: string,
  params: unknown[],
  fallback: string,
): Promise<T[]> {
  try {
    const result = await getPool().query<T>(text, params);
    return result.rows;
  } catch (error) {
    throw toDatabaseError(error, fallback);
  }
}

/** Run a statement that returns zero or one row. */
export async function queryOne<T extends QueryResultRow>(
  text: string,
  params: unknown[],
  fallback: string,
): Promise<T | null> {
  const rows = await query<T>(text, params, fallback);
  return rows[0] ?? null;
}

/**
 * Assert that a statement which must return its row actually returned one.
 * A missing row here is a database fault, not a 404.
 */
export function requireRow<T>(row: T | null | undefined, fallback: string): T {
  if (row === null || row === undefined) throw toDatabaseError(new Error(fallback), fallback);
  return row;
}

/** Run a write and return the affected row count. */
export async function execute(text: string, params: unknown[], fallback: string): Promise<number> {
  try {
    const result = await getPool().query(text, params);
    return result.rowCount ?? 0;
  } catch (error) {
    throw toDatabaseError(error, fallback);
  }
}

/**
 * Run several statements in one transaction. Multi-step writes (delete a
 * profile and its Better Auth user, replace a midterm scope) must not leave a
 * half-applied row behind when a later statement fails.
 */
export async function transaction<T>(
  work: (client: PoolClient) => Promise<T>,
  fallback: string,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    try {
      await client.query('rollback');
    } catch {
      // The connection is already unusable; the pool will discard it.
    }
    throw toDatabaseError(error, fallback);
  } finally {
    client.release();
  }
}
