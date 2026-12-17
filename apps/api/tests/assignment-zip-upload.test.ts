import { afterAll, describe, expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { LocalContentStorage } from '../modules/catalog/infrastructure/storage/local-content-storage';

const root = join(process.cwd(), '.local', `zip-test-${crypto.randomUUID()}`);
const storage = new LocalContentStorage({
  root,
  secret: 'zip-test-secret',
  baseUrl: 'http://localhost:8000',
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

function writeUint16(target: Uint8Array, offset: number, value: number): void {
  new DataView(target.buffer, target.byteOffset, target.byteLength).setUint16(offset, value, true);
}

function writeUint32(target: Uint8Array, offset: number, value: number): void {
  new DataView(target.buffer, target.byteOffset, target.byteLength).setUint32(
    offset,
    value >>> 0,
    true,
  );
}

/** Build a stored ZIP archive with the given entries; names may include folders. */
function buildStoredZip(entries: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = encoder.encode(entry.content);
    const local = new Uint8Array(30);
    writeUint32(local, 0, 0x04034b50);
    writeUint16(local, 4, 20);
    writeUint16(local, 6, 0x0800);
    writeUint16(local, 26, nameBytes.length);
    writeUint32(local, 18, data.length);
    writeUint32(local, 22, data.length);
    localParts.push(local, nameBytes, data);

    const central = new Uint8Array(46);
    writeUint32(central, 0, 0x02014b50);
    writeUint16(central, 4, 20);
    writeUint16(central, 6, 20);
    writeUint16(central, 8, 0x0800);
    writeUint16(central, 28, nameBytes.length);
    writeUint32(central, 20, data.length);
    writeUint32(central, 24, data.length);
    writeUint32(central, 42, offset);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  writeUint32(eocd, 0, 0x06054b50);
  writeUint16(eocd, 8, entries.length);
  writeUint16(eocd, 10, entries.length);
  writeUint32(eocd, 12, centralSize);
  writeUint32(eocd, 16, offset);

  const total = offset + centralSize + eocd.length;
  const archive = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  return archive;
}

describe('assignment ZIP uploads', () => {
  test('accepts browser ZIP MIME variants and skips harmless OS metadata entries', async () => {
    const archive = buildStoredZip([
      { name: 'notes.pdf', content: '%PDF-1.7 hello' },
      { name: '__MACOSX/._notes.pdf', content: 'metadata' },
      { name: '.DS_Store', content: 'metadata' },
    ]);
    const file = new File([archive], 'notes.zip', { type: 'application/x-zip' });
    const stored = await storage.uploadAssignmentFile('assignment-1', file);
    expect(stored.mimeType).toBe('application/zip');
    expect(stored.sizeBytes).toBe(archive.length);

    const variant = new File([archive], 'notes.zip', { type: 'multipart/x-zip' });
    await expect(storage.uploadAssignmentFile('assignment-1', variant)).resolves.toBeDefined();
  });

  test('stores PDF, image and video files with their original type', async () => {
    const pdf = new File([new TextEncoder().encode('%PDF-1.7 hello')], 'work.pdf', {
      type: 'application/pdf',
    });
    const image = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      'photo.png',
      { type: 'image/png' },
    );
    const video = new File(
      [new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70])],
      'clip.mp4',
      { type: 'video/mp4' },
    );

    const storedPdf = await storage.uploadAssignmentFile('assignment-1', pdf);
    const storedImage = await storage.uploadAssignmentFile('assignment-1', image);
    const storedVideo = await storage.uploadAssignmentFile('assignment-1', video);

    expect(storedPdf.mimeType).toBe('application/pdf');
    expect(storedPdf.path.endsWith('.pdf')).toBe(true);
    expect(storedImage.mimeType).toBe('image/png');
    expect(storedImage.path.endsWith('.png')).toBe(true);
    expect(storedVideo.mimeType).toBe('video/mp4');
    expect(storedVideo.path.endsWith('.mp4')).toBe(true);
  });

  test('still rejects unsafe files inside a ZIP', async () => {
    const archive = buildStoredZip([{ name: 'malware.exe', content: 'MZ' }]);
    const file = new File([archive], 'unsafe.zip', { type: 'application/zip' });
    await expect(storage.uploadAssignmentFile('assignment-1', file)).rejects.toThrow(
      'This file type is not allowed',
    );
  });
});
