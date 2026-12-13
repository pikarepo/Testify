/**
 * The API base URL is hand-edited, so accept a missing scheme
 * (`localhost:8000/api` is the common mistake) and trailing slashes. Without a
 * scheme, a native fetch rejects the URL before it reaches the network.
 */
export function normalizeApiBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

/** Normalised base URL, or a clear error when none was configured. */
export function resolveApiBaseUrl(configured: string | undefined): string {
  if (!configured || !configured.trim()) {
    throw new Error(
      'EXPO_PUBLIC_API_URL is not set. Create apps/mobile/.env with the API base URL ' +
        '(including the /api suffix) and rebuild; Expo inlines it at build time.',
    );
  }

  const normalized = normalizeApiBaseUrl(configured);
  if (!/^https?:\/\//i.test(normalized)) {
    throw new Error(`EXPO_PUBLIC_API_URL must be an absolute http(s) URL, got "${configured}".`);
  }
  return normalized;
}

/** True when the host points at the device itself, which only works via a port forward. */
export function isLoopbackBaseUrl(baseUrl: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(baseUrl);
}
