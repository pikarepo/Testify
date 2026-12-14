/**
 * Small incremental SHA-256 in pure TypeScript.
 *
 * React Native has no file-streaming hash API, so the update manager reads
 * the downloaded APK as base64, decodes it, and feeds this hasher in slices.
 * The hasher itself is standard FIPS 180-4 SHA-256 and is unit-tested against
 * known vectors and `node:crypto`.
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

export class Sha256 {
  private h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  private readonly block = new Uint8Array(64);
  private buffered = 0;
  private totalBytes = 0;

  update(chunk: Uint8Array): void {
    this.totalBytes += chunk.length;
    let offset = 0;
    while (offset < chunk.length) {
      const take = Math.min(64 - this.buffered, chunk.length - offset);
      this.block.set(chunk.subarray(offset, offset + take), this.buffered);
      this.buffered += take;
      offset += take;
      if (this.buffered === 64) {
        this.processBlock(this.block, 0);
        this.buffered = 0;
      }
    }
  }

  /** Finalizes and returns the lowercase hex digest. Single use. */
  digestHex(): string {
    const bitLengthHi = Math.floor(this.totalBytes / 0x20000000);
    const bitLengthLo = (this.totalBytes * 8) >>> 0;

    // Padding: 0x80, then zeros until 56 bytes in the final block, then the
    // 64-bit big-endian bit length.
    this.block[this.buffered] = 0x80;
    this.buffered += 1;
    if (this.buffered > 56) {
      this.block.fill(0, this.buffered);
      this.processBlock(this.block, 0);
      this.buffered = 0;
    }
    this.block.fill(0, this.buffered, 56);
    const view = new DataView(this.block.buffer);
    view.setUint32(56, bitLengthHi, false);
    view.setUint32(60, bitLengthLo, false);
    this.processBlock(this.block, 0);

    let hex = '';
    for (const word of this.h) hex += word.toString(16).padStart(8, '0');
    return hex;
  }

  private processBlock(data: Uint8Array, offset: number): void {
    const w = new Uint32Array(64);
    const view = new DataView(data.buffer, data.byteOffset + offset, 64);
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(i * 4, false);

    for (let i = 16; i < 64; i += 1) {
      const s0 =
        (rotr(w[i - 15] ?? 0, 7) ^ rotr(w[i - 15] ?? 0, 18) ^ ((w[i - 15] ?? 0) >>> 3)) >>> 0;
      const s1 =
        (rotr(w[i - 2] ?? 0, 17) ^ rotr(w[i - 2] ?? 0, 19) ^ ((w[i - 2] ?? 0) >>> 10)) >>> 0;
      w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = this.h;
    // `this.h` is a Uint32Array; destructure into plain numbers.
    a = this.h[0] ?? 0;
    b = this.h[1] ?? 0;
    c = this.h[2] ?? 0;
    d = this.h[3] ?? 0;
    e = this.h[4] ?? 0;
    f = this.h[5] ?? 0;
    g = this.h[6] ?? 0;
    h = this.h[7] ?? 0;

    for (let i = 0; i < 64; i += 1) {
      const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + s1 + ch + (K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.h[0] = ((this.h[0] ?? 0) + a) >>> 0;
    this.h[1] = ((this.h[1] ?? 0) + b) >>> 0;
    this.h[2] = ((this.h[2] ?? 0) + c) >>> 0;
    this.h[3] = ((this.h[3] ?? 0) + d) >>> 0;
    this.h[4] = ((this.h[4] ?? 0) + e) >>> 0;
    this.h[5] = ((this.h[5] ?? 0) + f) >>> 0;
    this.h[6] = ((this.h[6] ?? 0) + g) >>> 0;
    this.h[7] = ((this.h[7] ?? 0) + h) >>> 0;
  }
}

/** One-shot helper for small inputs (tests, messages). */
export function sha256Hex(data: Uint8Array): string {
  const hasher = new Sha256();
  hasher.update(data);
  return hasher.digestHex();
}

/** Standard base64 decode without relying on a global `atob`. */
export function decodeBase64ToBytes(value: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Map<string, number>();
  for (let i = 0; i < alphabet.length; i += 1) lookup.set(alphabet[i] ?? '', i);

  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of value) {
    if (char === '=' || char === '\n' || char === '\r' || char === ' ' || char === '\t') continue;
    const sextet = lookup.get(char);
    if (sextet === undefined) continue;
    buffer = (buffer << 6) | sextet;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}
