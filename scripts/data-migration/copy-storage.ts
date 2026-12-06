/**
 * Copy every object in a private Supabase Storage bucket to a local folder and
 * print a JSON manifest. Credentials are read from the environment only; the
 * values are never printed.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     bun copy-storage.ts <outDir> [bucket]
 */
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const outDir = process.argv[2];
const bucket = process.argv[3] ?? process.env.SUPABASE_BUCKET ?? 'chapter-content';
const baseUrl = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? '';

if (!outDir) throw new Error('usage: bun copy-storage.ts <outDir> [bucket]');
if (!baseUrl || !key) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for storage copy.');
}

interface Entry {
  name: string;
  id: string | null;
  metadata: { mimetype?: string; size?: number } | null;
}

interface FileRecord {
  path: string;
  size: number;
  sha256: string;
}

const headers = { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' };

async function list(prefix: string): Promise<Entry[]> {
  const response = await fetch(`${baseUrl}/storage/v1/object/list/${bucket}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prefix, limit: 1000, offset: 0 }),
  });
  if (!response.ok) {
    throw new Error(`storage list failed (${response.status}): ${await response.text()}`);
  }
  return (await response.json()) as Entry[];
}

const files: FileRecord[] = [];
let bytes = 0;

async function walk(prefix: string): Promise<void> {
  for (const entry of await list(prefix)) {
    const path = `${prefix}${entry.name}`;
    if (!entry.id) {
      await walk(`${path}/`);
      continue;
    }

    const download = await fetch(
      `${baseUrl}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`,
      { headers },
    );
    if (!download.ok) {
      throw new Error(`storage download failed for ${path} (${download.status})`);
    }
    const buffer = Buffer.from(await download.arrayBuffer());
    const sha256 = new Bun.CryptoHasher('sha256').update(buffer).digest('hex');
    await mkdir(dirname(join(outDir, path)), { recursive: true });
    await Bun.write(join(outDir, path), buffer);
    files.push({ path, size: buffer.byteLength, sha256 });
    bytes += buffer.byteLength;
  }
}

await walk('');
console.log(JSON.stringify({ bucket, count: files.length, bytes, files }, null, 2));
