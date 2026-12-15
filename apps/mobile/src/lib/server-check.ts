/**
 * Server confirmation for a candidate server URL.
 *
 * Rule: the test request goes ONLY to the new URL the user typed.
 * It never goes to the old saved URL, and never goes through the shared
 * http client (that client sends to the currently configured URL).
 *
 * The URL is saved as the default only after the new server answers with
 * the expected Go Quiz response. See `GET /api/server/check` in apps/api.
 */

export const SERVER_CHECK_SERVICE = 'go-quiz-api';
export const SERVER_CHECK_TIMEOUT_MS = 10_000;

export type ServerCheckResult = { ok: true } | { ok: false; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** `GET {apiBaseUrl}/server/check` — apiBaseUrl already ends with `/api`. */
export function serverCheckUrl(apiBaseUrl: string): string {
  const base = apiBaseUrl.replace(/\/+$/, '');
  return `${base}/server/check`;
}

/** Strict check: only our API server passes. A random web page must not pass. */
export function parseServerCheck(body: unknown): boolean {
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) return false;
  const data = body.data;
  return data.ok === true && data.service === SERVER_CHECK_SERVICE;
}

export async function verifyServerUrl(
  apiBaseUrl: string,
  fetcher: typeof fetch = fetch,
  timeoutMs: number = SERVER_CHECK_TIMEOUT_MS,
): Promise<ServerCheckResult> {
  const url = serverCheckUrl(apiBaseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetcher(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch {
    return {
      ok: false,
      message:
        'Could not reach that server. Check the URL and your internet connection, then try again.',
    };
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const message = `That address answered HTTP ${response.status}. It is not a Go Quiz server, or the server is not ready. The URL was not saved.`;
    return { ok: false, message };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return {
      ok: false,
      message: 'That server answered, but not as a Go Quiz server. The URL was not saved.',
    };
  }

  if (!parseServerCheck(body)) {
    return {
      ok: false,
      message: 'That server answered, but it is not a Go Quiz server. The URL was not saved.',
    };
  }

  return { ok: true };
}
