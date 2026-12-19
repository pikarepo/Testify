import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { jsonBodyLimit, releasePublishBodyLimit } from '../request-limits';

describe('jsonBodyLimit', () => {
  test('caps JSON bodies but leaves multipart uploads to the route limit', async () => {
    const app = new Hono();
    app.post('/json', jsonBodyLimit(16), (c) => c.text('ok'));
    app.post('/upload', jsonBodyLimit(16), (c) => c.text('ok'));

    const payload = 'x'.repeat(64);

    const json = await app.request('/json', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ payload }),
    });
    expect(json.status).toBe(413);

    const form = new FormData();
    form.set('file', new File([payload], 'notes.pdf', { type: 'application/pdf' }));
    const upload = await app.request('/upload', { method: 'POST', body: form });
    expect(upload.status).toBe(200);
  });

  test('exempts only the exact publish POST path and keeps other API paths strict', async () => {
    const app = new Hono();
    app.use('/api/*', jsonBodyLimit(16));
    app.post('/api/app/version/publish', (c) => c.text('publish'));
    app.post('/api/app/version/publish-other', (c) => c.text('other'));
    app.post('/api/app/version/latest', (c) => c.text('latest'));

    const payload = 'x'.repeat(64);

    const publish = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.android.package-archive' },
      body: payload,
    });
    expect(publish.status).toBe(200);

    const publishOther = await app.request('/api/app/version/publish-other', {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.android.package-archive' },
      body: payload,
    });
    expect(publishOther.status).toBe(413);

    const latest = await app.request('/api/app/version/latest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ payload }),
    });
    expect(latest.status).toBe(413);
  });

  test('releasePublishBodyLimit enforces the dedicated upload cap', async () => {
    const app = new Hono();
    app.post('/publish', releasePublishBodyLimit(16), (c) => c.text('ok'));

    const small = await app.request('/publish', { method: 'POST', body: 'x'.repeat(8) });
    expect(small.status).toBe(200);

    const large = await app.request('/publish', { method: 'POST', body: 'x'.repeat(64) });
    expect(large.status).toBe(413);
  });
});
