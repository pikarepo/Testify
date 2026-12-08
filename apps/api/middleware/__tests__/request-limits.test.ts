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
});
