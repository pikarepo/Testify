import { BadRequestError } from 'app-domain';
import { describe, expect, mock, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { DEFAULT_CORS_ORIGINS, resolveCorsOrigin } from '../lib/env';

const storageSecret = 'bucket policy denied: storage.internal.example/service-account';

describe('CORS origin allowlist (offline)', () => {
  test('credentials are only paired with an explicitly allowed origin', async () => {
    const allowed = 'https://app.example';
    const app = new Hono();
    app.use(
      '*',
      cors({
        origin: (origin) => resolveCorsOrigin(origin, [allowed]),
        credentials: true,
        allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
        allowHeaders: ['Content-Type', 'Authorization'],
      }),
    );
    app.get('/health', (c) => c.json({ ok: true }));

    const trusted = await app.request('http://localhost/health', { headers: { Origin: allowed } });
    expect(trusted.headers.get('access-control-allow-origin')).toBe(allowed);
    expect(trusted.headers.get('access-control-allow-credentials')).toBe('true');

    for (const origin of ['https://evil.example', 'null']) {
      const response = await app.request('http://localhost/health', { headers: { Origin: origin } });
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  test('the dev fallback never reflects an arbitrary origin or a wildcard', () => {
    expect(resolveCorsOrigin('https://evil.example')).toBeUndefined();
    expect(resolveCorsOrigin('https://evil.example', DEFAULT_CORS_ORIGINS)).toBeUndefined();
    expect(DEFAULT_CORS_ORIGINS.every((origin) => origin.startsWith('http://localhost:'))).toBe(
      true,
    );
    expect(resolveCorsOrigin(undefined, DEFAULT_CORS_ORIGINS)).toBe(DEFAULT_CORS_ORIGINS[0]);
  });
});

const fakeDb = {
  storage: {
    from: () => ({
      upload: async () => ({ error: { message: storageSecret } }),
    }),
  },
};

// Mock before loading the storage module, mirroring the existing offline tests.
mock.module('../lib/supabase', () => ({
  getSupabaseAdmin: () => fakeDb,
  getSupabaseAnon: () => fakeDb,
  isSupabaseConfigured: () => true,
}));

const { ContentStorage } = await import('../modules/catalog/infrastructure/content-storage');
const storage = new ContentStorage();

async function expectSafeUploadError(
  upload: () => Promise<unknown>,
  expectedMessage: string,
): Promise<void> {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    let failure: unknown;
    try {
      await upload();
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(BadRequestError);
    expect((failure as Error).message).toBe(expectedMessage);
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).toContain(storageSecret);
  } finally {
    warn.mockRestore();
  }
}

describe('upload failure messages (offline)', () => {
  test('PDF uploads hide Supabase details but log them internally', async () => {
    await expectSafeUploadError(
      () => storage.uploadPdf('chapter', new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })),
      'Could not upload the PDF. Please try again.',
    );
  });

  test('image uploads hide Supabase details but log them internally', async () => {
    await expectSafeUploadError(
      () => storage.uploadImage('chapter', new File(['png'], 'pic.png', { type: 'image/png' })),
      'Could not upload the image. Please try again.',
    );
  });

  test('ZIP uploads hide storage details and the caller-supplied label', async () => {
    await expectSafeUploadError(
      () =>
        storage.uploadZip(
          'chapter',
          new File(['PK'], 'ignored.zip', { type: 'application/zip' }),
          'private-bank-title',
        ),
      'Could not upload the ZIP archive. Please try again.',
    );
  });
});
