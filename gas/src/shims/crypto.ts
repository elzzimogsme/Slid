/** `node:crypto` replacement: only what the server modules use. */
import { platform } from '../platform';
import { toHex, utf8encode } from '../bytes';

export function randomBytes(n: number): Uint8Array {
  return platform().randomBytes(n);
}
/** Uniform integer in [min, max) by rejection sampling (no modulo bias – odds depend on this). */
export function randomInt(min: number, max?: number): number {
  if (max === undefined) {
    max = min;
    min = 0;
  }
  const range = max - min;
  if (!Number.isSafeInteger(range) || range <= 0 || range > 2 ** 32) throw new RangeError('randomInt range');
  const limit = Math.floor(2 ** 32 / range) * range;
  for (;;) {
    const b = platform().randomBytes(4);
    const x = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
    if (x < limit) return min + (x % range);
  }
}
export function createHash(alg: string) {
  if (alg !== 'sha256') throw new Error('only sha256 is supported');
  let data = '';
  const h = {
    update(s: string) {
      data += s;
      return h;
    },
    digest(enc?: string) {
      const d = platform().sha256(utf8encode(data));
      if (enc === 'hex') return toHex(d);
      throw new Error('only hex digests are supported');
    },
  };
  return h;
}
