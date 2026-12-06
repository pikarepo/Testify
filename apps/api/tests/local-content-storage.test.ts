import { afterAll, describe, expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { LocalContentStorage } from '../modules/catalog/infrastructure/storage/local-content-storage';

const root = join(process.cwd(), '.local', `storage-test-${crypto.randomUUID()}`);
const storage = new LocalContentStorage({
  root,
  secret: 'storage-test-secret',
  baseUrl: 'http://localhost:8000',
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('LocalContentStorage', () => {
  test('uploads, downloads, signs, and removes a PDF byte-for-byte', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.7 test content');
    const file = new File([bytes], 'chapter.pdf', { type: 'application/pdf' });

    const stored = await storage.uploadPdf('chapter-id', file);
    expect(stored.path.startsWith('chapter-id/pdf/')).toBe(true);
    expect(stored.mimeType).toBe('application/pdf');

    const downloaded = new Uint8Array(await storage.download(stored.path));
    expect([...downloaded]).toEqual([...bytes]);

    const url = await storage.signedUrl(stored.path);
    expect(url).toStartWith('http://localhost:8000/api/catalog/content/signed?token=');
    const token = new URL(url!).searchParams.get('token')!;
    const signed = await storage.verifySignedUrl(token);
    expect(signed).toEqual({ path: stored.path, mimeType: 'application/pdf' });
    expect(await storage.verifySignedUrl('not-a-token')).toBeNull();

    await storage.remove(stored.path);
    await expect(storage.download(stored.path)).rejects.toThrow();
  });

  test('rejects traversal paths and empty signed paths', async () => {
    expect(await storage.signedUrl(null)).toBeNull();
    await expect(storage.download('../etc/passwd')).rejects.toThrow();
    expect(await storage.verifySignedUrl('forged')).toBeNull();
  });
});
