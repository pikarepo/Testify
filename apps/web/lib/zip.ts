const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const UTF8_FLAG = 0x0800;
const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;

const CRC_TABLE = buildCrcTable();

function buildCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    const source = new Blob([copy]);
    const stream = source.stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    // Older browsers may not support deflate-raw; the archive falls back to store.
    return null;
  }
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const time =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: day };
}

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

function safeEntryName(name: string): string {
  const base = name.split(/[\\/]/).pop()?.trim() ?? '';
  return base || 'file';
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Wrap one file in a ZIP archive (stored as-is when compression does not help). */
export async function ensureZipFile(
  file: File,
  options: { maxBytes?: number } = {},
): Promise<File> {
  const maxBytes = options.maxBytes ?? MAX_ZIP_BYTES;
  if (file.name.toLowerCase().endsWith('.zip')) {
    if (file.size > maxBytes) {
      throw new Error(
        `The ZIP file is too large. Files must be ${formatBytes(maxBytes)} or smaller.`,
      );
    }
    return file;
  }
  if (file.size > maxBytes) {
    throw new Error(`The file is too large. Files must be ${formatBytes(maxBytes)} or smaller.`);
  }

  const original = new Uint8Array(await file.arrayBuffer());
  if (original.length === 0) throw new Error('Choose a file to upload.');

  const compressed = await deflateRaw(original);
  const useDeflate = compressed !== null && compressed.length < original.length;
  const payload = useDeflate ? compressed : original;
  const method = useDeflate ? METHOD_DEFLATE : METHOD_STORED;

  const entryName = safeEntryName(file.name);
  const nameBytes = new TextEncoder().encode(entryName);
  const checksum = crc32(original);
  const timestamp = dosDateTime(new Date());

  const localHeader = new Uint8Array(30);
  writeUint32(localHeader, 0, 0x04034b50);
  writeUint16(localHeader, 4, 20);
  writeUint16(localHeader, 6, UTF8_FLAG);
  writeUint16(localHeader, 8, method);
  writeUint16(localHeader, 10, timestamp.time);
  writeUint16(localHeader, 12, timestamp.date);
  writeUint32(localHeader, 14, checksum);
  writeUint32(localHeader, 18, payload.length);
  writeUint32(localHeader, 22, original.length);
  writeUint16(localHeader, 26, nameBytes.length);
  writeUint16(localHeader, 28, 0);

  const localOffset = 0;
  const centralOffset = localHeader.length + nameBytes.length + payload.length;

  const centralHeader = new Uint8Array(46);
  writeUint32(centralHeader, 0, 0x02014b50);
  writeUint16(centralHeader, 4, 20);
  writeUint16(centralHeader, 6, 20);
  writeUint16(centralHeader, 8, UTF8_FLAG);
  writeUint16(centralHeader, 10, method);
  writeUint16(centralHeader, 12, timestamp.time);
  writeUint16(centralHeader, 14, timestamp.date);
  writeUint32(centralHeader, 16, checksum);
  writeUint32(centralHeader, 20, payload.length);
  writeUint32(centralHeader, 24, original.length);
  writeUint16(centralHeader, 28, nameBytes.length);
  writeUint16(centralHeader, 30, 0);
  writeUint16(centralHeader, 32, 0);
  writeUint16(centralHeader, 34, 0);
  writeUint16(centralHeader, 36, 0);
  writeUint32(centralHeader, 38, 0);
  writeUint32(centralHeader, 42, localOffset);

  const centralSize = centralHeader.length + nameBytes.length;
  const archive = new Uint8Array(centralOffset + centralSize + 22);
  let cursor = 0;
  archive.set(localHeader, cursor);
  cursor += localHeader.length;
  archive.set(nameBytes, cursor);
  cursor += nameBytes.length;
  archive.set(payload, cursor);
  cursor += payload.length;
  archive.set(centralHeader, cursor);
  cursor += centralHeader.length;
  archive.set(nameBytes, cursor);
  cursor += nameBytes.length;

  const endRecord = new Uint8Array(22);
  writeUint32(endRecord, 0, 0x06054b50);
  writeUint16(endRecord, 4, 0);
  writeUint16(endRecord, 6, 0);
  writeUint16(endRecord, 8, 1);
  writeUint16(endRecord, 10, 1);
  writeUint32(endRecord, 12, centralSize);
  writeUint32(endRecord, 16, centralOffset);
  writeUint16(endRecord, 20, 0);
  archive.set(endRecord, cursor);

  if (archive.length > maxBytes) {
    throw new Error(
      `The compressed file is too large. Files must be ${formatBytes(maxBytes)} or smaller.`,
    );
  }

  const zipName = `${entryName.replace(/\.[^./\\]+$/, '') || 'file'}.zip`;
  return new File([archive], zipName, { type: 'application/zip' });
}
