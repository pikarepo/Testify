import { describe, expect, test } from 'bun:test';
import {
  apkFilename,
  downloadPercent,
  downloadReleaseApk,
  fetchLatestRelease,
  formatApkSize,
  formatReleaseDate,
  parseLatestRelease,
  ReleaseError,
  shortChecksum,
} from '../android-release';

const digest = 'a'.repeat(64);

const validBody = {
  success: true,
  data: {
    version: '2.4.0',
    versionCode: 42,
    minimumSupportedVersionCode: 7,
    releaseDate: '2026-01-05T10:00:00.000Z',
    downloadUrl: '/api/app/version/download',
    apk: { size: 25_000_000, sha256: digest },
  },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function fakeFetch(response: Response): typeof fetch {
  return (async () => response) as unknown as typeof fetch;
}

describe('parseLatestRelease', () => {
  test('accepts a well-formed release', () => {
    const release = parseLatestRelease(validBody);
    expect(release.version).toBe('2.4.0');
    expect(release.versionCode).toBe(42);
    expect(release.apk.sha256).toBe(digest);
  });

  test('rejects malformed bodies, absolute URLs and bad checksums', () => {
    const bad: unknown[] = [
      null,
      {},
      { success: false, data: validBody.data },
      { ...validBody, data: { ...validBody.data, downloadUrl: 'https://evil.example/a.apk' } },
      { ...validBody, data: { ...validBody.data, apk: { size: 1, sha256: 'nope' } } },
      { ...validBody, data: { ...validBody.data, versionCode: 0 } },
      { ...validBody, data: { ...validBody.data, releaseDate: 'not-a-date' } },
    ];
    for (const body of bad) {
      expect(() => parseLatestRelease(body)).toThrow(ReleaseError);
    }
  });
});

describe('fetchLatestRelease', () => {
  test('maps 404 to unavailable and other failures to failed', async () => {
    expect(await fetchLatestRelease(fakeFetch(jsonResponse(404, {})))).toEqual({
      status: 'unavailable',
    });
    expect(await fetchLatestRelease(fakeFetch(jsonResponse(500, {})))).toEqual({
      status: 'failed',
    });
    expect(
      await fetchLatestRelease((async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch),
    ).toEqual({ status: 'failed' });
  });

  test('requests the latest endpoint and returns the release', async () => {
    let requested = '';
    const fetcher = (async (input: RequestInfo | URL) => {
      requested = String(input);
      return jsonResponse(200, validBody);
    }) as typeof fetch;
    const result = await fetchLatestRelease(fetcher);
    expect(requested).toContain('/api/app/version/latest');
    expect(result.status).toBe('ready');
  });
});

describe('download helpers', () => {
  test('percent, size, date and checksum shortening', () => {
    expect(downloadPercent(50, 200)).toBe(25);
    expect(downloadPercent(300, 200)).toBe(100);
    expect(downloadPercent(10, null)).toBeNull();
    expect(formatApkSize(512)).toBe('512 B');
    expect(formatApkSize(25_000_000)).toBe('24 MB');
    expect(formatReleaseDate('2026-01-05T10:00:00.000Z', 'en-US')).toContain('2026');
    expect(shortChecksum(digest)).toBe(`${'a'.repeat(16)}…`);
  });
});

describe('downloadReleaseApk', () => {
  const bytes = new TextEncoder().encode('fake-apk-bytes-for-download-test');

  async function sha256Hex(data: Uint8Array): Promise<string> {
    const digestBuffer = await crypto.subtle.digest('SHA-256', data as BufferSource);
    return [...new Uint8Array(digestBuffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function releaseFor(data: Uint8Array) {
    const sha = await sha256Hex(data);
    return {
      version: '1.0.0',
      versionCode: 3,
      minimumSupportedVersionCode: 1,
      releaseDate: '2026-01-01T00:00:00.000Z',
      downloadUrl: '/api/app/version/download',
      apk: { size: data.byteLength, sha256: sha },
    };
  }

  function apkResponse(
    body: BodyInit,
    sha: string,
    type = 'application/vnd.android.package-archive',
  ) {
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': type,
        'x-release-sha256': sha,
        'content-length': String(bytes.byteLength),
      },
    });
  }

  test('verifies size and checksum, and reports progress', async () => {
    const release = await releaseFor(bytes);
    const seen: Array<[number, number | null]> = [];
    const result = await downloadReleaseApk(
      release,
      (received, total) => seen.push([received, total]),
      fakeFetch(apkResponse(bytes, release.apk.sha256)),
    );
    expect(result.filename).toBe('go-quiz-android-3.apk');
    expect(result.blob.size).toBe(bytes.byteLength);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.at(-1)).toEqual([bytes.byteLength, bytes.byteLength]);
  });

  test('rejects a wrong checksum and a non-APK content type', async () => {
    const release = await releaseFor(bytes);
    await expect(
      downloadReleaseApk(release, () => {}, fakeFetch(apkResponse(bytes, '0'.repeat(64)))),
    ).rejects.toThrow(ReleaseError);
    await expect(
      downloadReleaseApk(
        release,
        () => {},
        fakeFetch(apkResponse(bytes, release.apk.sha256, 'application/json')),
      ),
    ).rejects.toThrow(ReleaseError);
  });

  test('rejects a 404 and a truncated body', async () => {
    const release = await releaseFor(bytes);
    await expect(
      downloadReleaseApk(release, () => {}, fakeFetch(new Response(null, { status: 404 }))),
    ).rejects.toMatchObject({ kind: 'unavailable' });

    const truncated = bytes.slice(0, 4);
    await expect(
      downloadReleaseApk(release, () => {}, fakeFetch(apkResponse(truncated, release.apk.sha256))),
    ).rejects.toThrow(ReleaseError);
  });

  test('filename uses the version code, never a stored path', () => {
    expect(apkFilename(awaitRelease())).toBe('go-quiz-android-42.apk');
    function awaitRelease() {
      return parseLatestRelease(validBody);
    }
  });
});
