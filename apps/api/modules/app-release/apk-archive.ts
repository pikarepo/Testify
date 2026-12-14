/**
 * Minimal APK structure validation.
 *
 * An APK is a ZIP archive whose manifest lives at `AndroidManifest.xml`. The
 * release pipeline only needs to reject non-archives and truncated uploads, so
 * this reads the ZIP central directory instead of pulling in an archive
 * library or trusting the uploaded file name.
 */

const ZIP_LOCAL_HEADER = [0x50, 0x4b, 0x03, 0x04]; // "PK\x03\x04"
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const EOCD_MIN_BYTES = 22;
const EOCD_MAX_SEARCH = 66_000;
const ANDROID_MANIFEST_ENTRY = 'AndroidManifest.xml';

export class InvalidApkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidApkError';
  }
}

function hasZipMagic(header: Uint8Array): boolean {
  return ZIP_LOCAL_HEADER.every((byte, index) => header[index] === byte);
}

/** Finds the End Of Central Directory record, scanning backwards as ZIP requires. */
function findEocd(tail: Uint8Array): number {
  for (let offset = tail.length - EOCD_MIN_BYTES; offset >= 0; offset -= 1) {
    const view = new DataView(tail.buffer, tail.byteOffset + offset, 4);
    if (view.getUint32(0, true) === END_OF_CENTRAL_DIRECTORY) return offset;
  }
  return -1;
}

function readEntryNames(centralDirectory: Uint8Array, entryCount: number): string[] {
  const names: string[] = [];
  const view = new DataView(
    centralDirectory.buffer,
    centralDirectory.byteOffset,
    centralDirectory.byteLength,
  );
  let cursor = 0;

  for (let entry = 0; entry < entryCount; entry += 1) {
    if (cursor + 46 > view.byteLength) break;
    if (view.getUint32(cursor, true) !== CENTRAL_DIRECTORY_ENTRY) break;

    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const nameStart = cursor + 46;

    if (nameStart + nameLength > view.byteLength) break;
    const nameBytes = centralDirectory.slice(nameStart, nameStart + nameLength);
    names.push(new TextDecoder().decode(nameBytes));

    cursor = nameStart + nameLength + extraLength + commentLength;
  }

  return names;
}

/**
 * Rejects anything that is not a readable APK archive with a manifest.
 * Throws `InvalidApkError` with a caller-safe message.
 */
export async function assertValidApk(file: Bun.BunFile, size: number): Promise<void> {
  if (size < 1_024) {
    throw new InvalidApkError('The uploaded file is too small to be an APK.');
  }

  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!hasZipMagic(header)) {
    throw new InvalidApkError('The uploaded file is not a ZIP/APK archive.');
  }

  const tailLength = Math.min(size, EOCD_MAX_SEARCH);
  const tail = new Uint8Array(await file.slice(size - tailLength, size).arrayBuffer());
  const eocdOffset = findEocd(tail);
  if (eocdOffset < 0) {
    throw new InvalidApkError('The APK archive is truncated (no central directory found).');
  }

  const eocd = new DataView(tail.buffer, tail.byteOffset + eocdOffset, EOCD_MIN_BYTES);
  const entryCount = eocd.getUint16(10, true);
  const centralDirectorySize = eocd.getUint32(12, true);
  const centralDirectoryOffset = eocd.getUint32(16, true);

  if (entryCount === 0) {
    throw new InvalidApkError('The APK archive is empty.');
  }
  if (centralDirectoryOffset + centralDirectorySize > size) {
    throw new InvalidApkError('The APK archive is truncated.');
  }

  const centralDirectory = new Uint8Array(
    await file
      .slice(centralDirectoryOffset, centralDirectoryOffset + centralDirectorySize)
      .arrayBuffer(),
  );
  const names = readEntryNames(centralDirectory, entryCount);

  if (!names.includes(ANDROID_MANIFEST_ENTRY)) {
    throw new InvalidApkError('The archive has no AndroidManifest.xml entry, so it is not an APK.');
  }
}
