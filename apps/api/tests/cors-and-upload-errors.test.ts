import { describe, expect, spyOn, test } from 'bun:test';
import { BadRequestError } from 'app-domain';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { DEFAULT_CORS_ORIGINS, resolveCorsOrigin } from '../lib/env';
import { LocalContentStorage } from '../modules/catalog/infrastructure/storage/local-content-storage';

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
      const response = await app.request('http://localhost/health', {
        headers: { Origin: origin },
      });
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

// A regular file cannot be a storage root, so every write fails with an
// operator-visible filesystem error while the client sees a safe message.
const storage = new LocalContentStorage({ root: process.execPath, secret: 'test-secret' });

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
  } finally {
    warn.mockRestore();
  }
}

describe('upload failure messages (offline)', () => {
  test('PDF uploads hide filesystem details but log them internally', async () => {
    await expectSafeUploadError(
      () =>
        storage.uploadPdf('chapter', new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })),
      'Could not upload the PDF. Please try again.',
    );
  });

  test('image uploads hide filesystem details but log them internally', async () => {
    await expectSafeUploadError(
      () =>
        storage.uploadImage(
          'chapter',
          new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'pic.png', {
            type: 'image/png',
          }),
        ),
      'Could not upload the image. Please try again.',
    );
  });

  test('ZIP uploads hide storage details and the caller-supplied label', async () => {
    await expectSafeUploadError(
      () =>
        storage.uploadZip(
          'chapter',
          new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'ignored.zip', {
            type: 'application/zip',
          }),
          'private-bank-title',
        ),
      'Could not upload the ZIP archive. Please try again.',
    );
  });
});
