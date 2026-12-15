export async function computeSha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// RFC 1321 MD5 Shift Amounts and Sine Table Constants
const MD5_SHIFTS = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]);

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

/**
 * Pure TypeScript RFC 1321 MD5 hash implementation (Web Crypto omits MD5).
 */
export function computeMd5(bytes: Uint8Array): string {
  const origLenBytes = bytes.length;
  const bitLen = BigInt(origLenBytes) * 8n;
  const paddedLen = (((origLenBytes + 8) >>> 6) + 1) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[origLenBytes] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Number(bitLen & 0xffffffffn), true);
  view.setUint32(paddedLen - 4, Number((bitLen >> 32n) & 0xffffffffn), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;

      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
      const s = MD5_SHIFTS[i];
      const rotated = ((sum << s) | (sum >>> (32 - s))) >>> 0;

      A = D;
      D = C;
      C = B;
      B = (B + rotated) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);

  return Array.from(out)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeFileHashes(
  file: File
): Promise<{ sha256: string; md5: string; fileSize: number }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const [sha256, md5] = await Promise.all([computeSha256(bytes), Promise.resolve(computeMd5(bytes))]);
  return { sha256, md5, fileSize: bytes.length };
}

export function normalizeOptionalHexHash(raw: string | undefined, expectedLength: 32 | 64): string {
  if (!raw) return '';
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return '';
  const regex = expectedLength === 64 ? /^[a-f0-9]{64}$/ : /^[a-f0-9]{32}$/;
  if (!regex.test(cleaned)) {
    throw new Error(
      `${expectedLength === 64 ? 'SHA-256' : 'MD5'} hash must be exactly ${expectedLength} hexadecimal characters.`
    );
  }
  return cleaned;
}
