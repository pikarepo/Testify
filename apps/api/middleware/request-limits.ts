import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';

const DEFAULT_MAX_BODY_BYTES = 1_000_000; // 1 MB JSON/form payloads
const DEFAULT_MAX_UPLOAD_BYTES = 10_000_000; // 10 MB file uploads
const MAX_MULTIPART_BYTES = 60_000_000; // hard ceiling before route upload limits
const MAX_URL_LENGTH = 2_048;
const MAX_QUERY_STRING_LENGTH = 2_048;
const MAX_PARAM_LENGTH = 512;
const MAX_PARAM_COUNT = 50;
const MAX_QUERY_PARAM_COUNT = 100;
// The Android release publish endpoint has its own security boundary: the
// route authenticates the deployment token before it applies its dedicated
// body cap. The generic cap skips only this exact POST path; every other API
// path keeps the strict limit.
const RELEASE_PUBLISH_PATH = '/api/app/version/publish';
// CI-publish ceiling only. It matches the release store cap (150 MB).
const PUBLISH_MAX_BYTES = 150_000_000;

function tooLarge(c: Context<AppEnv>, message: string) {
  return c.json(
    {
      success: false,
      error: {
        code: 'REQUEST_TOO_LARGE',
        message,
      },
    },
    413,
  );
}

function badRequest(c: Context<AppEnv>, message: string) {
  return c.json(
    {
      success: false,
      error: {
        code: 'INVALID_REQUEST',
        message,
      },
    },
    400,
  );
}

export function requestGuards() {
  return createMiddleware<AppEnv>(async (c, next) => {
    const url = new URL(c.req.url);

    if (url.pathname.length + url.search.length > MAX_URL_LENGTH) {
      return badRequest(c, 'Request URL is too long.');
    }
    if (url.search.length > MAX_QUERY_STRING_LENGTH) {
      return badRequest(c, 'Query string is too long.');
    }

    let queryCount = 0;
    for (const [key, value] of url.searchParams.entries()) {
      queryCount += 1;
      if (queryCount > MAX_QUERY_PARAM_COUNT) {
        return badRequest(c, 'Too many query parameters.');
      }
      if (key.length > MAX_PARAM_LENGTH || value.length > MAX_PARAM_LENGTH) {
        return badRequest(c, 'Query parameter is too long.');
      }
    }

    const params = c.req.param() as Record<string, string>;
    const paramEntries = Object.entries(params ?? {});
    if (paramEntries.length > MAX_PARAM_COUNT) {
      return badRequest(c, 'Too many route parameters.');
    }
    for (const [key, value] of paramEntries) {
      if (String(key).length > MAX_PARAM_LENGTH || String(value).length > MAX_PARAM_LENGTH) {
        return badRequest(c, 'Route parameter is too long.');
      }
    }

    await next();
  });
}

export function jsonBodyLimit(maxSize = DEFAULT_MAX_BODY_BYTES) {
  const limit = bodyLimit({
    maxSize,
    onError: (c) => tooLarge(c, 'Request body is too large.'),
  });

  // This guard is mounted on `/api/*`, so a 1 MB cap here would run before the
  // per-route upload limits and reject every legitimate file upload. Multipart
  // bodies get a hard ceiling instead; the upload routes still enforce their
  // own 10/15/50 MB limits after this point.
  const multipartCeiling = bodyLimit({
    maxSize: MAX_MULTIPART_BYTES,
    onError: (c) => tooLarge(c, 'Uploaded file is too large.'),
  });

  return createMiddleware<AppEnv>(async (c, next) => {
    const pathname = new URL(c.req.url).pathname;
    if (c.req.method === 'POST' && pathname === RELEASE_PUBLISH_PATH) {
      // The publish route authenticates first, then applies its own limit.
      return next();
    }
    const contentType = c.req.header('content-type')?.toLowerCase() ?? '';
    if (contentType.startsWith('multipart/form-data')) {
      return multipartCeiling(c, next);
    }
    return limit(c, next);
  });
}

/** Dedicated size cap for the authenticated publish route only. */
export function releasePublishBodyLimit(maxSize = PUBLISH_MAX_BYTES) {
  return bodyLimit({
    maxSize,
    onError: (c) => tooLarge(c, 'Uploaded file is too large.'),
  });
}

export function uploadBodyLimit(maxSize = DEFAULT_MAX_UPLOAD_BYTES) {
  return bodyLimit({
    maxSize,
    onError: (c) => tooLarge(c, 'Uploaded file is too large.'),
  });
}

export const REQUEST_LIMITS = {
  defaultMaxBodyBytes: DEFAULT_MAX_BODY_BYTES,
  defaultMaxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES,
  maxUrlLength: MAX_URL_LENGTH,
  maxQueryStringLength: MAX_QUERY_STRING_LENGTH,
  maxParamLength: MAX_PARAM_LENGTH,
  maxParamCount: MAX_PARAM_COUNT,
  maxQueryParamCount: MAX_QUERY_PARAM_COUNT,
} as const;
