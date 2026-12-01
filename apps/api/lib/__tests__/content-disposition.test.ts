import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { contentDisposition } from '../content-disposition';

const ID = '11111111-1111-4111-8111-111111111111';

describe('Content-Disposition for multilingual content', () => {
  test('keeps an ASCII title readable', () => {
    const header = contentDisposition('Binary notes.pdf', ID, 'application/pdf');
    expect(header).toContain('filename="Binary notes.pdf"');
    expect(header).toContain("filename*=UTF-8''Binary%20notes.pdf");
  });

  test('encodes Urdu and emoji titles into a valid header', () => {
    const header = contentDisposition('اردو نوٹس 😀.pdf', ID, 'application/pdf');
    expect(header).toContain(`filename="____ ____ __.pdf"`);
    expect(header).toContain("filename*=UTF-8''");
    expect(header).toContain('%D8%A7%D8%B1%D8%AF%D9%88');
    expect(header).toContain('%F0%9F%98%80');
    expect(/^[\x20-\x7e]+$/.test(header)).toBe(true);
  });

  test('truncates by grapheme, never splitting an emoji surrogate pair', () => {
    const header = contentDisposition('😀'.repeat(120), ID, 'application/zip');
    const encoded = header.split("filename*=UTF-8''")[1] ?? '';
    expect(encoded.match(/%F0%9F%98%80/g)?.length).toBe(100);
    expect(encoded).not.toContain('%ED');
    expect(header.endsWith('.zip')).toBe(true);
  });

  test('never emits quotes, backslashes or control chars in the ASCII name', () => {
    const header = contentDisposition('a"b\\c\r\nnotes.pdf', ID, 'application/pdf');
    const ascii = header.match(/filename="([^"]*)"/)?.[1] ?? '';
    expect(ascii).not.toMatch(/["\\;]/);
    expect(ascii).not.toMatch(/[\r\n]/);
  });

  test('Hono/Bun accepts the header and the browser gets both names', async () => {
    const app = new Hono();
    app.get('/download', (c) => {
      c.header('Content-Disposition', contentDisposition('سبق 😀.pdf', ID, 'application/pdf'));
      return c.text('ok');
    });
    const response = await app.request('http://localhost/download');
    expect(response.status).toBe(200);
    const header = response.headers.get('content-disposition') ?? '';
    expect(header).toContain('filename="___ __.pdf"');
    expect(header).toContain('%F0%9F%98%80.pdf');
  });
});
