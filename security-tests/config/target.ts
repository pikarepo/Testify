import { assertSafeTarget, isDestructiveTestingAllowed, isLocalHost } from './safety-guard';

function readTargetUrl(): URL {
  const raw = process.env.TEST_BASE_URL?.trim();

  if (!raw) {
    throw new Error(
      'TEST_BASE_URL is required. Example: TEST_BASE_URL=http://127.0.0.1:8000/api bun test security-tests/',
    );
  }

  let parsed: URL;

  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`TEST_BASE_URL is not a valid URL: ${raw}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`TEST_BASE_URL must use http or https: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('TEST_BASE_URL must not contain credentials.');
  }

  if (parsed.search || parsed.hash) {
    throw new Error('TEST_BASE_URL must not contain a query string or fragment.');
  }

  assertSafeTarget(parsed);
  return parsed;
}

const parsedTarget = readTargetUrl();
const normalizedPath = parsedTarget.pathname.replace(/\/+$/, '');
const baseUrl = `${parsedTarget.origin}${normalizedPath}`;

export const target = {
  baseUrl,
  origin: parsedTarget.origin,
  hostname: parsedTarget.hostname,
  isLocal: isLocalHost(parsedTarget.hostname),
  destructiveAllowed: isDestructiveTestingAllowed(parsedTarget),
} as const;

export function apiUrl(path: string): string {
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${target.baseUrl}${suffix}`;
}

export function originUrl(path: string): string {
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${target.origin}${suffix}`;
}
