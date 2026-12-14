import type { Context } from 'hono';
import { Hono } from 'hono';
import type { AppEnv } from '../../core/http/app-env';
import { env } from '../../lib/env';
import type { AndroidReleaseMetadata } from './app-release.types';
import { ReleaseError } from './app-release.types';
import type { ActiveRelease, AndroidReleaseStore } from './release-store';

const APK_CONTENT_TYPE = 'application/vnd.android.package-archive';
const VERSION_CODE_HEADER = 'x-release-code';
const VERSION_NAME_HEADER = 'x-release-version';
const SHA256_HEADER = 'x-release-sha256';
const MIN_VERSION_CODE_HEADER = 'x-release-min-code';
const MAX_VERSION_CODE = 2_100_000_000;

/**
 * Self-hosted Android release endpoints, mounted at `/api/app/version`:
 *
 *   GET  /check?versionCode=<n>  public; tells a client whether an update exists
 *   GET  /latest                 public; active release for the website download page
 *   GET  /download               public; streams the active APK
 *   POST /publish                CI only; Bearer ANDROID_RELEASE_TOKEN, raw APK body
 *
 * Metadata travels in headers on publish so the body can be the raw APK and
 * stream straight to disk (see `release-store.ts`). No filesystem path is
 * ever returned to a client.
 */
export function createAppReleaseRoutes(store: AndroidReleaseStore) {
  const routes = new Hono<AppEnv>();

  const fail = (c: Context<AppEnv>, error: ReleaseError) => {
    const body = { success: false, error: { code: error.code, message: error.message } };
    switch (error.status) {
      case 400:
        return c.json(body, 400);
      case 409:
        return c.json(body, 409);
      case 413:
        return c.json(body, 413);
      case 422:
        return c.json(body, 422);
      case 424:
        return c.json(body, 424);
      default:
        return c.json(body, 500);
    }
  };

  routes.get('/check', async (c) => {
    const raw = c.req.query('versionCode');
    const current = raw === undefined || raw === '' ? NaN : Number(raw);
    if (!Number.isInteger(current) || current < 0 || current > MAX_VERSION_CODE) {
      return c.json(
        {
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'versionCode must be a non-negative integer.',
          },
        },
        400,
      );
    }

    let metadata: AndroidReleaseMetadata | null;
    try {
      metadata = await store.readActive();
    } catch {
      return c.json(
        {
          success: false,
          error: { code: 'STORAGE_FAILURE', message: 'The active release could not be read.' },
        },
        500,
      );
    }

    if (!metadata) return c.json({ success: true, data: { available: false } }, 200);

    const updateAvailable = metadata.versionCode > current;
    return c.json(
      {
        success: true,
        data: {
          available: updateAvailable,
          ...metadata,
          forceUpdate: current < metadata.minimumSupportedVersionCode && updateAvailable,
        },
      },
      200,
    );
  });

  routes.get('/latest', async (c) => {
    let metadata: AndroidReleaseMetadata | null;
    try {
      metadata = await store.readActive();
    } catch {
      return c.json(
        {
          success: false,
          error: { code: 'STORAGE_FAILURE', message: 'The active release could not be read.' },
        },
        500,
      );
    }

    if (!metadata) {
      return c.json(
        {
          success: false,
          error: { code: 'NO_RELEASE', message: 'No Android release has been published yet.' },
        },
        404,
      );
    }

    return c.json(
      {
        success: true,
        data: {
          version: metadata.version,
          versionCode: metadata.versionCode,
          minimumSupportedVersionCode: metadata.minimumSupportedVersionCode,
          releaseDate: metadata.releaseDate,
          downloadUrl: '/api/app/version/download',
          apk: { size: metadata.apk.size, sha256: metadata.apk.sha256 },
        },
      },
      200,
    );
  });

  routes.get('/download', async (c) => {
    let active: ActiveRelease | null;
    try {
      active = await store.openActive();
    } catch {
      return c.json(
        {
          success: false,
          error: { code: 'STORAGE_FAILURE', message: 'The active release could not be opened.' },
        },
        500,
      );
    }

    if (!active) {
      return c.json(
        {
          success: false,
          error: { code: 'NO_RELEASE', message: 'No Android release has been published yet.' },
        },
        404,
      );
    }

    const { metadata, file } = active;
    return new Response(file.stream(), {
      status: 200,
      headers: {
        'Content-Type': APK_CONTENT_TYPE,
        'Content-Length': String(metadata.apk.size),
        // A fresh published release always has a new name; never cache the old one.
        'Cache-Control': 'no-store',
        'X-Release-Version': metadata.version,
        'X-Release-Code': String(metadata.versionCode),
        'X-Release-Sha256': metadata.apk.sha256,
      },
    });
  });

  routes.post('/publish', async (c) => {
    // Read live so a rotated token takes effect without a restart (and so
    // tests that set the variable after import are honoured).
    const token = (process.env.ANDROID_RELEASE_TOKEN ?? env.androidReleaseToken).trim();
    if (!token) {
      return c.json(
        {
          success: false,
          error: {
            code: 'PUBLISH_DISABLED',
            message: 'Publishing is disabled: ANDROID_RELEASE_TOKEN is not configured.',
          },
        },
        503,
      );
    }

    const provided = bearerToken(c.req.header('authorization'));
    if (!provided || provided.length !== token.length || !constantTimeEqual(provided, token)) {
      return c.json(
        {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'A valid release token is required.' },
        },
        401,
      );
    }

    const versionName = c.req.header(VERSION_NAME_HEADER)?.trim() ?? '';
    const versionCode = parseVersionCode(c.req.header(VERSION_CODE_HEADER));
    const sha256 = c.req.header(SHA256_HEADER)?.trim() ?? '';
    if (!versionName || versionCode === null || !/^[a-fA-F0-9]{64}$/.test(sha256)) {
      return c.json(
        {
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message:
              'Required headers: X-Release-Version, X-Release-Code (integer), X-Release-Sha256 (64 hex chars).',
          },
        },
        400,
      );
    }

    try {
      const metadata = await store.publish({
        versionName,
        versionCode,
        sha256,
        minimumSupportedVersionCode:
          parseVersionCode(c.req.header(MIN_VERSION_CODE_HEADER)) ?? undefined,
        body: toAsyncIterable(c.req.raw.body),
        contentLength: parseContentLength(c.req.header('content-length')),
      });
      return c.json({ success: true, data: { published: true, ...metadata } }, 201);
    } catch (error) {
      if (error instanceof ReleaseError) return fail(c, error);
      return c.json(
        {
          success: false,
          error: { code: 'STORAGE_FAILURE', message: 'The release could not be stored.' },
        },
        500,
      );
    }
  });

  return routes;
}

function parseVersionCode(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_VERSION_CODE ? parsed : null;
}

function parseContentLength(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.byteLength !== right.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < left.byteLength; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

/** Bun/undici bodies are web streams; the store consumes an async iterable. */
async function* toAsyncIterable(
  body: ReadableStream<Uint8Array> | null,
): AsyncGenerator<Uint8Array> {
  if (!body) return;
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}
