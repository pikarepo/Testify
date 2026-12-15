import { describe, expect, test } from 'bun:test';
import { parseServerCheck, serverCheckUrl, verifyServerUrl } from './server-check';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const goodBody = { success: true, data: { ok: true, service: 'go-quiz-api' } };

describe('serverCheckUrl', () => {
  test('builds the check path on the candidate URL', () => {
    expect(serverCheckUrl('https://new.example.com/api')).toBe(
      'https://new.example.com/api/server/check',
    );
    expect(serverCheckUrl('https://new.example.com/api/')).toBe(
      'https://new.example.com/api/server/check',
    );
  });
});

describe('parseServerCheck', () => {
  test('accepts only the exact Go Quiz answer', () => {
    expect(parseServerCheck(goodBody)).toBe(true);
    expect(parseServerCheck({ success: true, data: { ok: true, service: 'other' } })).toBe(false);
    expect(parseServerCheck({ success: false, data: { ok: true, service: 'go-quiz-api' } })).toBe(
      false,
    );
    expect(parseServerCheck({ success: true, data: { ok: false, service: 'go-quiz-api' } })).toBe(
      false,
    );
    expect(parseServerCheck(null)).toBe(false);
    expect(parseServerCheck('<html>hello</html>')).toBe(false);
  });
});

describe('verifyServerUrl', () => {
  test('sends the test only to the new URL and passes on the Go Quiz answer', async () => {
    const seen: string[] = [];
    const fetcher: typeof fetch = async (input) => {
      seen.push(String(input));
      return jsonResponse(goodBody);
    };

    const result = await verifyServerUrl('https://new.example.com/api', fetcher);

    expect(result.ok).toBe(true);
    expect(seen).toEqual(['https://new.example.com/api/server/check']);
  });

  test('fails on an HTTP error status', async () => {
    const fetcher: typeof fetch = async () => jsonResponse({ nope: true }, 404);
    const result = await verifyServerUrl('https://new.example.com/api', fetcher);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('HTTP 404');
  });

  test('fails when the answer is not a Go Quiz server', async () => {
    const fetcher: typeof fetch = async () =>
      jsonResponse({ success: true, data: { ok: true, service: 'random-site' } });
    const result = await verifyServerUrl('https://new.example.com/api', fetcher);
    expect(result.ok).toBe(false);
  });

  test('fails when the server cannot be reached', async () => {
    const fetcher: typeof fetch = async () => {
      throw new Error('Network request failed');
    };
    const result = await verifyServerUrl('https://new.example.com/api', fetcher);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('Could not reach');
  });

  test('fails cleanly when the timeout aborts the request', async () => {
    const fetcher: typeof fetch = async (_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal) {
          signal.addEventListener('abort', () => reject(new Error('AbortError')));
        }
      });
    };
    const result = await verifyServerUrl('https://new.example.com/api', fetcher, 20);
    expect(result.ok).toBe(false);
  });
});
