import { describe, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { decodeBase64ToBytes, Sha256, sha256Hex } from './sha256';

function nodeSha(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

describe('sha256Hex', () => {
  test('matches known vectors', () => {
    expect(sha256Hex(new Uint8Array(0))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(
      sha256Hex(
        new TextEncoder().encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
      ),
    ).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });

  test('matches node:crypto on random inputs of many sizes', () => {
    for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1_000, 65_537]) {
      const data = randomBytes(size);
      expect(sha256Hex(new Uint8Array(data))).toBe(nodeSha(new Uint8Array(data)));
    }
  });
});

describe('Sha256 incremental', () => {
  test('chunked updates equal the one-shot digest', () => {
    const data = randomBytes(200_003);
    const hasher = new Sha256();
    for (let offset = 0; offset < data.length; offset += 7_919) {
      hasher.update(new Uint8Array(data.subarray(offset, offset + 7_919)));
    }
    expect(hasher.digestHex()).toBe(nodeSha(new Uint8Array(data)));
  });
});

describe('decodeBase64ToBytes', () => {
  test('decodes standard and padded base64', () => {
    expect([...decodeBase64ToBytes('')]).toEqual([]);
    expect([...decodeBase64ToBytes('YWI=')]).toEqual([0x61, 0x62]);
    expect([...decodeBase64ToBytes('YWJj')]).toEqual([0x61, 0x62, 0x63]);
    expect([...decodeBase64ToBytes('YWJjZA==')]).toEqual([0x61, 0x62, 0x63, 0x64]);
  });

  test('round-trips random bytes', () => {
    const data = randomBytes(5_000);
    const encoded = Buffer.from(data).toString('base64');
    expect([...decodeBase64ToBytes(encoded)]).toEqual([...data]);
  });
});
