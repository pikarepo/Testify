import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { jsonBodyLimit } from '../middleware/request-limits';
import type { AndroidReleaseMetadata } from '../modules/app-release/app-release.types';
import { AndroidReleaseStore } from '../modules/app-release/release-store';

/**
 * Builds the smallest file the APK validator accepts: one local entry, one
 * central directory record, and an end-of-central-directory record. The
 * validator only reads the central directory, so entry contents are padding.
 */
function makeApk(entryName = 'AndroidManifest.xml', padBytes = 2_048): Buffer {
  const name = Buffer.from(entryName, 'utf8');
  const content = Buffer.alloc(padBytes, 0x61);

  const local = Buffer.alloc(30 + name.length + content.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);
  content.copy(local, 30 + name.length);

  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(content.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(name.length, 28);
  name.copy(central, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length, 16);

  return Buffer.concat([local, central, eocd]);
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function bodyOf(bytes: Buffer): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield bytes;
  })();
}

const root = join(process.cwd(), '.local', `release-test-${crypto.randomUUID()}`);
let store: AndroidReleaseStore;

beforeEach(async () => {
  await rm(root, { recursive: true, force: true });
  store = new AndroidReleaseStore({
    rootDir: root,
    now: () => new Date('2026-01-01T00:00:00.000Z'),
  });
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

async function publishApk(
  target: AndroidReleaseStore,
  versionCode: number,
  bytes: Buffer,
  overrides: { sha256?: string; versionName?: string } = {},
): Promise<AndroidReleaseMetadata> {
  return target.publish({
    versionName: overrides.versionName ?? `1.${versionCode}.0`,
    versionCode,
    sha256: overrides.sha256 ?? sha256Hex(bytes),
    body: bodyOf(bytes),
  });
}

describe('AndroidReleaseStore', () => {
  test('publishes a valid APK and serves it back byte for byte', async () => {
    const bytes = makeApk();
    const metadata = await publishApk(store, 2, bytes);

    expect(metadata.versionCode).toBe(2);
    expect(metadata.version).toBe('1.2.0');
    expect(metadata.releaseDate).toBe('2026-01-01T00:00:00.000Z');
    expect(metadata.apk.filename).toBe(`2-${sha256Hex(bytes).slice(0, 16)}.apk`);
    expect(metadata.apk.sha256).toBe(sha256Hex(bytes));
    expect(metadata.apk.size).toBe(bytes.length);

    const active = await store.openActive();
    expect(active?.metadata).toEqual(metadata);
    const served = new Uint8Array(await (active?.file.arrayBuffer() ?? new ArrayBuffer(0)));
    expect([...served]).toEqual([...bytes]);
  });

  test('rejects a checksum mismatch and keeps the previous release', async () => {
    const first = makeApk('AndroidManifest.xml', 2_048);
    await publishApk(store, 2, first);
    const before = await store.readActive();

    const second = makeApk('AndroidManifest.xml', 3_000);
    await expect(publishApk(store, 3, second, { sha256: '0'.repeat(64) })).rejects.toMatchObject({
      code: 'CHECKSUM_MISMATCH',
      status: 422,
    });

    expect(await store.readActive()).toEqual(before);
    const files = await readdir(join(root, 'apk'));
    const kept = before?.apk.filename;
    expect(kept).toBeDefined();
    if (kept) expect(files).toEqual([kept]);
  });

  test('rejects archives without a manifest and non-ZIP uploads', async () => {
    await expect(publishApk(store, 2, makeApk('not-an-apk.txt'))).rejects.toMatchObject({
      code: 'INVALID_APK',
      status: 422,
    });

    const junk = Buffer.alloc(2_048, 0x7a);
    await expect(publishApk(store, 2, junk)).rejects.toMatchObject({
      code: 'INVALID_APK',
      status: 422,
    });
    expect(await store.readActive()).toBeNull();
  });

  test('rejects duplicate and older versionCodes', async () => {
    await publishApk(store, 5, makeApk());

    await expect(publishApk(store, 5, makeApk('AndroidManifest.xml', 2_500))).rejects.toMatchObject(
      { code: 'VERSION_CONFLICT', status: 409 },
    );
    await expect(publishApk(store, 4, makeApk('AndroidManifest.xml', 2_500))).rejects.toMatchObject(
      { code: 'VERSION_CONFLICT', status: 409 },
    );
    expect((await store.readActive())?.versionCode).toBe(5);
  });

  test('activates a newer release and deletes the old APK', async () => {
    const first = await publishApk(store, 2, makeApk('AndroidManifest.xml', 2_048));
    const second = await publishApk(store, 3, makeApk('AndroidManifest.xml', 2_600));

    expect(second.versionCode).toBe(3);
    expect(await store.readActive()).toEqual(second);
    expect(await readdir(join(root, 'apk'))).toEqual([second.apk.filename]);

    const oldPath = join(root, 'apk', first.apk.filename);
    await expect(stat(oldPath)).rejects.toThrow();
  });

  test('rejects while another publish holds the lock', async () => {
    await store.init();
    await writeFile(join(root, 'release.lock'), 'held');
    await expect(publishApk(store, 2, makeApk())).rejects.toMatchObject({
      code: 'RELEASE_IN_PROGRESS',
      status: 409,
    });
  });

  test('rejects uploads over the size cap', async () => {
    const small = new AndroidReleaseStore({ rootDir: join(root, 'small'), maxBytes: 512 });
    await expect(publishApk(small, 1, makeApk())).rejects.toMatchObject({
      code: 'RELEASE_TOO_LARGE',
      status: 413,
    });
    expect(await small.readActive()).toBeNull();
  });

  test('rejects invalid version metadata', async () => {
    await expect(publishApk(store, 0, makeApk())).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
      status: 400,
    });
    await expect(
      publishApk(store, 2, makeApk(), { versionName: 'bad name!' }),
    ).rejects.toMatchObject({ code: 'INVALID_REQUEST', status: 400 });
  });

  test('removes temp uploads left by an interrupted publish', async () => {
    await store.init();
    const stale = join(root, 'tmp', 'stale.apk');
    await mkdir(join(root, 'tmp'), { recursive: true });
    await writeFile(stale, makeApk());
    const old = new Date(Date.now() - 20 * 60_000);
    const { utimes } = await import('node:fs/promises');
    await utimes(stale, old, old);

    await store.cleanupStaleTemps();
    await expect(stat(stale)).rejects.toThrow();
  });
});

describe('app version routes', () => {
  async function makeApp() {
    process.env.ANDROID_RELEASE_TOKEN = 'route-test-token';
    const { createAppReleaseRoutes } = await import('../modules/app-release/app-release.routes');
    const app = new Hono();
    app.use('/api/*', jsonBodyLimit());
    app.route('/api/app/version', createAppReleaseRoutes(store));
    return app;
  }

  test('check reports no release, then an update with force flag', async () => {
    const app = await makeApp();
    const empty = await app.request('/api/app/version/check?versionCode=1');
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ success: true, data: { available: false } });

    const bytes = makeApk();
    await store.publish({
      versionName: '2.0.0',
      versionCode: 5,
      sha256: sha256Hex(bytes),
      minimumSupportedVersionCode: 3,
      body: bodyOf(bytes),
    });

    const older = await app.request('/api/app/version/check?versionCode=2');
    const olderBody = (await older.json()) as {
      data: { available: boolean; forceUpdate: boolean; version: string };
    };
    expect(older.status).toBe(200);
    expect(olderBody.data.available).toBe(true);
    expect(olderBody.data.forceUpdate).toBe(true);
    expect(olderBody.data.version).toBe('2.0.0');
    // No server filesystem path leaks to clients.
    expect(JSON.stringify(olderBody)).not.toContain(root);

    const current = await app.request('/api/app/version/check?versionCode=5');
    const currentBody = (await current.json()) as { data: { available: boolean } };
    expect(currentBody.data.available).toBe(false);
  });

  test('check rejects a bad versionCode', async () => {
    const app = await makeApp();
    for (const query of ['', '?versionCode=-1', '?versionCode=abc', '?versionCode=1.5']) {
      const res = await app.request(`/api/app/version/check${query}`);
      expect(res.status).toBe(400);
    }
  });

  test('publish needs the token and the metadata headers', async () => {
    const app = await makeApp();
    const bytes = makeApk();
    const headers = {
      'Content-Type': 'application/vnd.android.package-archive',
      'X-Release-Version': '2.0.0',
      'X-Release-Code': '7',
      'X-Release-Sha256': sha256Hex(bytes),
    };

    const noToken = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers,
      body: bytes,
    });
    expect(noToken.status).toBe(401);

    const wrongToken = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { ...headers, Authorization: 'Bearer wrong' },
      body: bytes,
    });
    expect(wrongToken.status).toBe(401);

    const missingHeaders = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { Authorization: 'Bearer route-test-token' },
      body: bytes,
    });
    expect(missingHeaders.status).toBe(400);

    const ok = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { ...headers, Authorization: 'Bearer route-test-token' },
      body: bytes,
    });
    expect(ok.status).toBe(201);
    const okBody = (await ok.json()) as { data: { versionCode: number; published: boolean } };
    expect(okBody.data).toMatchObject({ published: true, versionCode: 7 });

    const duplicate = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { ...headers, Authorization: 'Bearer route-test-token' },
      body: bytes,
    });
    expect(duplicate.status).toBe(409);
  });

  test('publish allows a >1 MB APK from CI token but keeps users on the 1 MB cap', async () => {
    const app = await makeApp();
    // >1 MB: the generic JSON cap (1,000,000 bytes) would drop this build.
    const large = makeApk('AndroidManifest.xml', 1_200_000);
    const headers = {
      'Content-Type': 'application/vnd.android.package-archive',
      'X-Release-Version': '3.0.0',
      'X-Release-Code': '20',
      'X-Release-Sha256': sha256Hex(large),
    };

    const noToken = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers,
      body: large,
    });
    expect(noToken.status).toBe(413);

    const ok = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { ...headers, Authorization: 'Bearer route-test-token' },
      body: large,
    });
    expect(ok.status).toBe(201);
    expect(((await ok.json()) as { data: { versionCode: number } }).data.versionCode).toBe(20);
    expect((await store.readActive())?.apk.size).toBe(large.length);
  });

  test('download streams the APK with checksum headers', async () => {
    const app = await makeApp();
    const bytes = makeApk();
    const digest = sha256Hex(bytes);
    await publishApk(store, 9, bytes);

    const res = await app.request('/api/app/version/download');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/vnd.android.package-archive');
    expect(res.headers.get('x-release-sha256')).toBe(digest);
    expect(res.headers.get('x-release-code')).toBe('9');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(bytes));
  });

  test('latest returns the active release, or 404 before any publish', async () => {
    const app = await makeApp();
    const missing = await app.request('/api/app/version/latest');
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as { error: { code: string } }).error.code).toBe('NO_RELEASE');

    const bytes = makeApk();
    const digest = sha256Hex(bytes);
    await store.publish({
      versionName: '2.0.0',
      versionCode: 5,
      sha256: digest,
      minimumSupportedVersionCode: 3,
      body: bodyOf(bytes),
    });

    const res = await app.request('/api/app/version/latest');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Record<string, unknown>;
    };
    expect(body.success).toBe(true);
    expect(body.data).toEqual({
      version: '2.0.0',
      versionCode: 5,
      minimumSupportedVersionCode: 3,
      releaseDate: '2026-01-01T00:00:00.000Z',
      downloadUrl: '/api/app/version/download',
      apk: { size: bytes.length, sha256: digest },
    });
    // The stored filename (a server path fragment) is never exposed.
    expect(JSON.stringify(body)).not.toContain('.apk');
    expect(JSON.stringify(body)).not.toContain(root);
  });

  test('download is 404 before any release exists', async () => {
    const app = await makeApp();
    const res = await app.request('/api/app/version/download');
    expect(res.status).toBe(404);
  });
});
