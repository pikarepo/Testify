import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import type { AuthAdapter } from '../adapters/auth';
import { authAdapter, configureAuthAdapter } from '../adapters/auth';
import {
  configureApiBaseUrl,
  configureEnrollmentCodeProvider,
  getEnrollmentCode,
  http,
  subscribeEnrollmentInvalid,
} from './http-client';
import { HttpError } from './http-error';

const originalFetch = globalThis.fetch;

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(handler: (call: FetchCall) => Response | Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return calls;
}

function fakeAuth(overrides: Partial<AuthAdapter> = {}): AuthAdapter {
  return {
    isSignedIn: () => false,
    getProfile: async () => null,
    setSession: async () => {},
    updateProfile: async () => {},
    clear: async () => {},
    ...overrides,
  };
}

beforeEach(() => {
  configureApiBaseUrl('/api');
  configureAuthAdapter(fakeAuth());
  configureEnrollmentCodeProvider(null);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  configureApiBaseUrl('/api');
  configureAuthAdapter(fakeAuth());
  configureEnrollmentCodeProvider(null);
});

describe('response envelope', () => {
  test('unwraps a success envelope', async () => {
    mockFetch(() => json({ success: true, data: { id: 'question-1' } }));

    await expect(http.get<{ id: string }>('/catalog/questions/q1')).resolves.toEqual({
      id: 'question-1',
    });
  });

  test('keeps pagination meta alongside the page data', async () => {
    const meta = {
      page: 2,
      limit: 10,
      total: 11,
      totalPages: 2,
      hasNextPage: false,
      hasPrevPage: true,
    };
    mockFetch(() => json({ data: [{ id: 'a' }], meta }));

    await expect(http.get('/analytics/students?page=2')).resolves.toEqual({
      data: [{ id: 'a' }],
      meta,
    });
  });

  test('returns a plain JSON body that is not wrapped in an envelope', async () => {
    mockFetch(() => json({ ok: true }));
    await expect(http.get('/health')).resolves.toEqual({ ok: true });
  });

  test('returns null for 204, 205 and empty 200 responses', async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    await expect(http.delete('/attempts/1')).resolves.toBeNull();

    mockFetch(() => new Response(null, { status: 205 }));
    await expect(http.post('/reset')).resolves.toBeNull();

    mockFetch(() => new Response('   ', { status: 200 }));
    await expect(http.get('/blank')).resolves.toBeNull();
  });
});

describe('errors', () => {
  test('turns a validation envelope into an HttpError with issues', async () => {
    const issues = [{ field: 'count', message: 'Too small' }];
    mockFetch(() =>
      json(
        {
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', issues },
        },
        400,
      ),
    );

    const error = (await http.post('/attempts', { count: 0 }).catch((cause) => cause)) as HttpError;

    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Invalid input');
    expect(error.issues).toEqual(issues);
    expect(error.isValidationError).toBe(true);
    expect(error.isAuthError).toBe(false);
  });

  test('surfaces Retry-After on a rate-limited response', async () => {
    mockFetch(
      () =>
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'RATE_LIMITED', message: 'Too many requests' },
          }),
          { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '2' } },
        ),
    );

    const error = (await http.get('/catalog/semesters').catch((cause) => cause)) as HttpError;

    expect(error.status).toBe(429);
    expect(error.isRateLimitError).toBe(true);
    expect(error.retryAfterMs).toBe(2_000);
  });

  test('ignores an unparseable Retry-After header', async () => {
    mockFetch(
      () =>
        new Response(JSON.stringify({ success: false, error: { code: 'SERVER_ERROR' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json', 'Retry-After': 'soon' },
        }),
    );

    const error = (await http.get('/catalog/semesters').catch((cause) => cause)) as HttpError;
    expect(error.status).toBe(503);
    expect(error.retryAfterMs).toBeUndefined();
  });

  test('honours success:false even when the transport status is 200', async () => {
    mockFetch(() => json({ success: false, error: { code: 'FORBIDDEN', message: 'No access' } }));

    const error = (await http.get('/admin/settings').catch((cause) => cause)) as HttpError;
    expect(error).toBeInstanceOf(HttpError);
    expect(error.code).toBe('FORBIDDEN');
  });

  test('falls back to INTERNAL_ERROR when an error envelope lacks details', async () => {
    mockFetch(() => json({ error: {} }, 500));

    const error = (await http.get('/analytics/overview').catch((cause) => cause)) as HttpError;
    expect(error.status).toBe(500);
    expect(error.code).toBe('INTERNAL_ERROR');
    expect(error.message).toBe('An unexpected error occurred');
  });

  test('reports an empty error response with its real status', async () => {
    mockFetch(() => new Response(null, { status: 503 }));

    const error = (await http.get('/down').catch((cause) => cause)) as HttpError;
    expect(error.status).toBe(503);
    expect(error.code).toBe('SERVER_ERROR');
    expect(error.message).toBe('HTTP Error 503');
  });

  test('keeps the HTTP status when a proxy returns non-JSON error HTML', async () => {
    mockFetch(() => new Response('<html>Bad gateway</html>', { status: 502 }));

    const error = (await http.get('/proxied').catch((cause) => cause)) as HttpError;
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(502);
    expect(error.code).toBe('SERVER_ERROR');
  });

  test('flags unparseable successful bodies as INVALID_JSON', async () => {
    mockFetch(() => new Response('<html>ok</html>', { status: 200 }));

    const error = (await http.get('/weird').catch((cause) => cause)) as HttpError;
    expect(error.code).toBe('INVALID_JSON');
    expect(error.message).toContain('unparseable');
  });

  test('wraps network failures with status 0', async () => {
    mockFetch(() => {
      throw new TypeError('fetch failed');
    });

    const error = (await http.get('/offline').catch((cause) => cause)) as HttpError;
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(0);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.isNetworkError).toBe(true);
    expect(error.message).toBe('fetch failed');
  });
});

describe('authentication', () => {
  test('attaches a stored bearer token', async () => {
    configureAuthAdapter(fakeAuth({ getAccessToken: async () => 'token-1' }));
    const calls = mockFetch(() => json({ data: null }));

    await http.get('/attempts/active');

    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer token-1');
  });

  test('skips the bearer token and 401 handling for public calls', async () => {
    let cleared = 0;
    configureAuthAdapter(
      fakeAuth({
        getAccessToken: async () => 'token-1',
        clear: async () => {
          cleared += 1;
        },
      }),
    );
    const calls = mockFetch(() => json({ error: { code: 'UNAUTHORIZED' } }, 401));

    const error = (await http
      .get('/auth/me', { auth: false })
      .catch((cause) => cause)) as HttpError;

    expect(error.status).toBe(401);
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBeNull();
    expect(cleared).toBe(0);
  });

  test('does not read or send a token when auth is disabled', async () => {
    let reads = 0;
    configureAuthAdapter(
      fakeAuth({
        getAccessToken: async () => {
          reads += 1;
          return 'token-1';
        },
      }),
    );
    mockFetch(() => json({ data: true }));

    await http.post('/auth/google', {}, { auth: false });

    expect(reads).toBe(0);
  });

  test('reads the bearer token only once per request', async () => {
    let reads = 0;
    configureAuthAdapter(
      fakeAuth({
        getAccessToken: async () => {
          reads += 1;
          return 'token-1';
        },
      }),
    );
    mockFetch(() => json({ data: null }));

    await http.get('/attempts/active');

    // The header and the post-401 comparison must use the same captured value.
    expect(reads).toBe(1);
  });

  test('adds the guest enrollment header only while signed out', async () => {
    configureEnrollmentCodeProvider(() => '  class-code  ');
    let calls = mockFetch(() => json({ data: [] }));

    await http.get('/catalog/questions');
    expect(new Headers(calls[0]?.init?.headers).get('X-Class-Enrollment-Code')).toBe('class-code');

    configureAuthAdapter(
      fakeAuth({ isSignedIn: () => true, getAccessToken: async () => 'token-1' }),
    );
    calls = mockFetch(() => json({ data: [] }));

    await http.get('/catalog/questions');
    expect(new Headers(calls[0]?.init?.headers).get('X-Class-Enrollment-Code')).toBeNull();
  });

  test('does not attach a guest code or emit invalidation for public calls', async () => {
    let events = 0;
    const unsubscribe = subscribeEnrollmentInvalid(() => {
      events += 1;
    });
    configureEnrollmentCodeProvider(() => 'class-code');
    const calls = mockFetch(() => json({ error: { code: 'FORBIDDEN' } }, 403));

    try {
      await http.get('/public/bootstrap', { auth: false }).catch(() => {});
      expect(new Headers(calls[0]?.init?.headers).get('X-Class-Enrollment-Code')).toBeNull();
      expect(events).toBe(0);
    } finally {
      unsubscribe();
    }
  });

  test('lets explicit headers override the defaults', async () => {
    configureAuthAdapter(fakeAuth({ getAccessToken: async () => 'token-1' }));
    const calls = mockFetch(() => json({ data: null }));

    await http.get('/analytics/export.csv', {
      headers: { Authorization: 'Basic abc', Accept: 'text/csv' },
    });

    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get('Authorization')).toBe('Basic abc');
    expect(headers.get('Accept')).toBe('text/csv');
  });

  test('clears the session on a 401 when the token has not changed', async () => {
    let cleared = 0;
    configureAuthAdapter(
      fakeAuth({
        getAccessToken: async () => 'token-1',
        clear: async () => {
          cleared += 1;
        },
      }),
    );
    mockFetch(() => json({ error: { code: 'UNAUTHORIZED' } }, 401));

    await http.get('/auth/me').catch(() => {});

    expect(cleared).toBe(1);
  });

  test('does not clear a session that was replaced mid-request', async () => {
    let cleared = 0;
    let token = 'old-token';
    configureAuthAdapter(
      fakeAuth({
        getAccessToken: async () => token,
        clear: async () => {
          cleared += 1;
        },
      }),
    );
    mockFetch(() => {
      // A fresh sign-in lands while the stale request is in flight.
      token = 'new-token';
      return json({ error: { code: 'UNAUTHORIZED' } }, 401);
    });

    await http.get('/auth/me').catch(() => {});

    expect(cleared).toBe(0);
  });

  test('clears a cookie session (no bearer token) on 401', async () => {
    let cleared = 0;
    configureAuthAdapter(
      fakeAuth({
        clear: async () => {
          cleared += 1;
        },
      }),
    );
    mockFetch(() => json({ error: { code: 'UNAUTHORIZED' } }, 401));

    await http.get('/attempts/active').catch(() => {});
    expect(cleared).toBe(1);
  });
});

describe('guest enrollment invalidation', () => {
  test('emits once when the server marks the stored enrollment code invalid', async () => {
    configureEnrollmentCodeProvider(() => 'class-code');
    let events = 0;
    const unsubscribe = subscribeEnrollmentInvalid(() => {
      events += 1;
    });
    mockFetch(() => json({ error: { code: 'ENROLLMENT_CODE_INVALID' } }, 403));

    try {
      await http.get('/catalog/chapters/c1/content').catch(() => {});
      expect(events).toBe(1);
    } finally {
      unsubscribe();
    }
  });

  test('does not emit for an unrelated 403 while a guest code is stored', async () => {
    configureEnrollmentCodeProvider(() => 'class-code');
    let events = 0;
    const unsubscribe = subscribeEnrollmentInvalid(() => {
      events += 1;
    });
    mockFetch(() => json({ error: { code: 'FORBIDDEN' } }, 403));

    try {
      await http.get('/catalog/assignments/a1/verify-password').catch(() => {});
      expect(events).toBe(0);
    } finally {
      unsubscribe();
    }
  });

  test('does not emit for signed-in users or when no code is stored', async () => {
    let events = 0;
    const unsubscribe = subscribeEnrollmentInvalid(() => {
      events += 1;
    });
    mockFetch(() => json({ error: { code: 'ENROLLMENT_CODE_INVALID' } }, 403));

    try {
      await http.get('/catalog/questions').catch(() => {});
      expect(events).toBe(0);

      configureAuthAdapter(fakeAuth({ isSignedIn: () => true }));
      configureEnrollmentCodeProvider(() => 'class-code');
      await http.get('/catalog/questions').catch(() => {});
      expect(events).toBe(0);
    } finally {
      unsubscribe();
    }
  });
});

describe('abort and timeout handling', () => {
  test('maps a caller abort to REQUEST_ABORTED', async () => {
    mockFetch(
      (call) =>
        new Promise<Response>((_resolve, reject) => {
          // Reject only when the client aborts its internal controller.
          const signal = call.init?.signal;
          const abort = () => reject(new DOMException('Aborted', 'AbortError'));
          if (signal?.aborted) {
            abort();
            return;
          }
          signal?.addEventListener('abort', abort);
        }),
    );
    const controller = new AbortController();
    const request = http.get('/slow', { signal: controller.signal });
    controller.abort();

    const error = (await request.catch((cause) => cause)) as HttpError;
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(499);
    expect(error.code).toBe('REQUEST_ABORTED');
    expect(error.isAbortError).toBe(true);
  });

  test('reports its own timeout as a network error', async () => {
    mockFetch(
      (call) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = call.init?.signal;
          const abort = () => reject(new DOMException('Aborted', 'AbortError'));
          if (signal?.aborted) {
            abort();
            return;
          }
          signal?.addEventListener('abort', abort);
        }),
    );

    const error = (await http
      .get('/stalled', { timeoutMs: 5 })
      .catch((cause) => cause)) as HttpError;
    expect(error.status).toBe(0);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toContain('took too long');
  });
});

describe('request serialization', () => {
  test('sends JSON bodies with a JSON content type', async () => {
    const calls = mockFetch(() => json({ data: null }));

    await http.post('/attempts', { questionCount: 10 });

    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ questionCount: 10 }));
    expect(calls[0]?.init?.method).toBe('POST');
  });

  test('leaves FormData boundaries to the platform', async () => {
    const form = new FormData();
    form.set('file', new Blob(['hello']), 'answer.pdf');
    const calls = mockFetch(() => json({ data: null }));

    await http.upload('/submissions/assignments/a1/pages', form);

    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get('Content-Type')).toBeNull();
    expect(calls[0]?.init?.body).toBe(form);
  });

  test('normalises the configured base URL', async () => {
    configureApiBaseUrl('http://localhost:8000/api/');
    const calls = mockFetch(() => json({ data: null }));

    await http.get('/auth/me');

    expect(calls[0]?.url).toBe('http://localhost:8000/api/auth/me');
  });
});

describe('enrollment code provider', () => {
  test('trims values and tolerates provider failures', () => {
    configureEnrollmentCodeProvider(() => '  abc  ');
    expect(getEnrollmentCode()).toBe('abc');

    configureEnrollmentCodeProvider(() => '   ');
    expect(getEnrollmentCode()).toBeNull();

    configureEnrollmentCodeProvider(() => {
      throw new Error('storage unavailable');
    });
    expect(getEnrollmentCode()).toBeNull();

    configureEnrollmentCodeProvider(() => null);
    expect(getEnrollmentCode()).toBeNull();

    expect(authAdapter.isSignedIn()).toBe(false);
  });
});
