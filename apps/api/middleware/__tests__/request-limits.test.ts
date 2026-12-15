import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { jsonBodyLimit } from '../request-limits';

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

  test('lets a token-bearing CI publish body pass the small JSON cap, keeps users strict', async () => {
    const app = new Hono();
    app.post('/api/app/version/publish', jsonBodyLimit(16), (c) => c.text('ok'));

    const apkBody = 'x'.repeat(64);
    const ciHeaders = {
      'content-type': 'application/vnd.android.package-archive',
      authorization: 'Bearer ci-token',
    };

    // GitHub CI publish carries a Bearer token: the loose publish ceiling
    // applies, so the 1 MB JSON cap cannot drop the build.
    const ci = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: ciHeaders,
      body: apkBody,
    });
    expect(ci.status).toBe(200);

    // The same large body without a Bearer token keeps the strict cap.
    const noToken = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.android.package-archive' },
      body: apkBody,
    });
    expect(noToken.status).toBe(413);

    // A JSON body on the publish path also keeps the strict cap.
    const jsonBody = await app.request('/api/app/version/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ci-token' },
      body: JSON.stringify({ payload: apkBody }),
    });
    expect(jsonBody.status).toBe(413);
  });
});
