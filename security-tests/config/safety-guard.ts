const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOCAL_HOSTS.has(host) || host.endsWith('.localhost');
}

export function assertSafeTarget(url: URL): void {
  const host = url.hostname.toLowerCase();

  if (isLocalHost(host)) {
    return;
  }

  if (host.includes('prod') || host.includes('production') || host === 'go-quiz.duckdns.org') {
    throw new Error(`Refusing to test production-like host: ${host}`);
  }

  const allowRemote = process.env.SECURITY_TEST_ALLOW_REMOTE === '1';
  const confirmDisposable = process.env.SECURITY_TEST_CONFIRM_DISPOSABLE === '1';

  if (!allowRemote || !confirmDisposable) {
    throw new Error(
      'Refusing non-local target. Set SECURITY_TEST_ALLOW_REMOTE=1 and SECURITY_TEST_CONFIRM_DISPOSABLE=1 only for an isolated test environment.',
    );
  }
}

export function isDestructiveTestingAllowed(url: URL): boolean {
  if (process.env.SECURITY_TEST_DISPOSABLE !== '1') {
    return false;
  }

  if (isLocalHost(url.hostname)) {
    return true;
  }

  return process.env.SECURITY_TEST_ALLOW_REMOTE === '1';
}
