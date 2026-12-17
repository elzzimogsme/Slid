// A stand-in for the Apps Script runtime: loads the BUILT bundle (gas/dist/Code.js) into a bare V8 context that has
// only what Apps Script provides, with UrlFetchApp implemented as a synchronous HTTP call (curl).
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID, createSign } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const dist = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist', 'Code.js');

export const EMULATOR_PROPS = {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
  FIREBASE_PROJECT_ID: 'demo-slid',
  FIREBASE_STORAGE_BUCKET: 'demo-slid.appspot.com',
};

export function createGasContext(props = EMULATOR_PROPS, onFetch = () => {}) {
  const cache = new Map();
  const resp = (code, text) => ({ getResponseCode: () => code, getContentText: () => text });
  const g = {
    console: { log() {}, warn() {}, error: (...a) => console.error('[gas]', ...a) },
    UrlFetchApp: {
      fetch(url, o) {
        onFetch(url);
        const args = ['-s', '-X', o.method.toUpperCase(), '-w', '\n%{http_code}'];
        for (const [k, v] of Object.entries(o.headers ?? {})) args.push('-H', `${k}: ${v}`);
        if (o.contentType) args.push('-H', `Content-Type: ${o.contentType}`);
        if (o.payload !== undefined) args.push('--data-binary', '@-');
        args.push(url);
        const out = execFileSync('curl', args, { input: o.payload ?? '', maxBuffer: 64 << 20 }).toString();
        const i = out.lastIndexOf('\n');
        return resp(Number(out.slice(i + 1)), out.slice(0, i));
      },
    },
    Utilities: {
      getUuid: () => randomUUID(),
      sleep() {},
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, v) => Array.from(createHash('sha256').update(typeof v === 'string' ? Buffer.from(v) : Buffer.from(v.map((x) => x & 255))).digest(), (x) => (x << 24) >> 24),
      computeRsaSha256Signature: (data, pem) => Array.from(createSign('RSA-SHA256').update(data).sign(pem), (x) => (x << 24) >> 24),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => void cache.set(k, v) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; }, getContent() { return this.t; } }) },
    ScriptApp: {},
    SpreadsheetApp: {},
  };
  const ctx = vm.createContext(g);
  vm.runInContext(readFileSync(dist, 'utf8'), ctx);
  return {
    ctx,
    post: (rpc) => JSON.parse(ctx.doPost({ postData: { contents: typeof rpc === 'string' ? rpc : JSON.stringify(rpc) } }).getContent()),
  };
}
