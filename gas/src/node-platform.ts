/* Node implementation of Platform, used by the integration tests that run the same code against the emulators. */
import { createHash, createSign, randomBytes } from 'node:crypto';
import type { Platform } from './platform';

const cache = new Map<string, { v: string; exp: number }>();

export const nodePlatform: Platform = {
  async fetch(req) {
    const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body });
    return { status: res.status, text: await res.text() };
  },
  sha256: (d) => new Uint8Array(createHash('sha256').update(d).digest()),
  randomBytes: (n) => new Uint8Array(randomBytes(n)),
  signRs256: (data, pem) => new Uint8Array(createSign('RSA-SHA256').update(data).sign(pem)),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  cacheGet(k) {
    const e = cache.get(k);
    return e && e.exp > Date.now() ? e.v : null;
  },
  cacheSet(k, v, s) {
    cache.set(k, { v, exp: Date.now() + s * 1000 });
  },
};
