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
// The Android release publish endpoint uploads a raw APK (see
// modules/app-release). It carries the release token, streams the body to
// disk, and enforces its own byte cap and checksum, so the generic 1 MB JSON
// cap must not reject it. Matched on a path suffix so the exemption survives
// a different mount prefix.
const RELEASE_PUBLISH_SUFFIX = '/app/version/publish';
const APK_CONTENT_TYPE = 'application/vnd.android.package-archive';
// CI-publish ceiling only. It matches the release store cap (150 MB). The
// loose limit applies ONLY to POST publish requests that carry a Bearer
// token header (the GitHub Actions publish step). Real app users never call
// this route, and the publish handler itself still rejects a wrong token
// with 401 before it stores anything. Requests without a Bearer header
// keep the strict 1 MB JSON cap, so this guard stays strict for users.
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

  // CI publish ceiling (see PUBLISH_MAX_BYTES). Used only for token-bearing
  // POST publish requests; the store still enforces its own 150 MB cap,
  // checksum, and the route still enforces the release token.
  const publishCeiling = bodyLimit({
    maxSize: PUBLISH_MAX_BYTES,
    onError: (c) => tooLarge(c, 'Uploaded file is too large.'),
  });

  return createMiddleware<AppEnv>(async (c, next) => {
    const contentType = c.req.header('content-type')?.toLowerCase() ?? '';
    const authorization = c.req.header('authorization')?.toLowerCase() ?? '';
    const hasBearerToken = authorization.startsWith('bearer ');
    const isApkPublish =
      c.req.method === 'POST' &&
      hasBearerToken &&
      new URL(c.req.url).pathname.endsWith(RELEASE_PUBLISH_SUFFIX) &&
      (contentType.startsWith(APK_CONTENT_TYPE) ||
        contentType.startsWith('application/octet-stream'));
    if (isApkPublish) {
      // GitHub CI publish: the APK streams to disk under the publish
      // ceiling. The strict 1 MB JSON cap must not drop the CI build here.
      return publishCeiling(c, next);
    }
    if (contentType.startsWith('multipart/form-data')) {
      return multipartCeiling(c, next);
    }
    return limit(c, next);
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
