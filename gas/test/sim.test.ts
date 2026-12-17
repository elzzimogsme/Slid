/**
 * Runs the BUILT Apps Script bundle (gas/dist/Code.js) inside a bare V8 context that has only what Apps Script
 * has (no Buffer, URL, TextEncoder, process, fetch, timers). UrlFetchApp is a *synchronous* HTTP call (curl),
 * exactly like the real thing, against the Firebase emulators. This proves doPost() really completes
 * synchronously through the SyncPromise shim and that nothing in the bundle needs Node.
 */
import { describe, expect, it, beforeAll } from 'vitest';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { newVerifiedUser } from '../../tests/helpers/authEmulator';

const props: Record<string, string> = {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
  FIREBASE_PROJECT_ID: 'demo-slid',
  FIREBASE_STORAGE_BUCKET: 'demo-slid.appspot.com',
};
const cache = new Map<string, string>();
let calls = 0;

function makeGlobals() {
  const resp = (code: number, text: string) => ({ getResponseCode: () => code, getContentText: () => text });
  return {
    console: { log() {}, error: (...a: unknown[]) => console.error('[gas]', ...a), warn() {} },
    UrlFetchApp: {
      fetch(url: string, o: { method: string; headers?: Record<string, string>; payload?: string; contentType?: string }) {
        calls++;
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
      computeDigest: (_a: string, v: string | number[]) => Array.from(createHash('sha256').update(typeof v === 'string' ? Buffer.from(v) : Buffer.from(v.map((x) => x & 255))).digest(), (x) => (x << 24) >> 24),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }) }) },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => void cache.set(k, v) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t: string) => ({ t, setMimeType() { return this; }, getContent() { return this.t; } }) },
    ScriptApp: {}, SpreadsheetApp: {},
  };
}

let ctx: vm.Context & Record<string, any>;
const post = (rpc: Record<string, unknown>) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(rpc) } }).getContent());

beforeAll(() => {
  ctx = vm.createContext(makeGlobals()) as never;
  vm.runInContext(readFileSync('gas/dist/Code.js', 'utf8'), ctx);
});

describe('Apps Script bundle in a bare runtime', () => {
  it('has none of the Node/browser globals', () => {
    for (const g of ['Buffer', 'TextEncoder', 'fetch', 'setTimeout', 'require']) expect(vm.runInContext(`typeof ${g}`, ctx)).toBe('undefined');
  });

  it('serves public packs synchronously', () => {
    const r = post({ path: '/api/packs' });
    expect(r.status).toBe(200);
    expect(r.data.packs.map((p: { id: string }) => p.id)).toContain('ps5-pro');
  });

  it('rejects a missing token, unknown routes and bad bodies', () => {
    expect(post({ path: '/api/me' }).error).toBe('not_signed_in');
    expect(post({ path: '/api/nope' }).status).toBe(404);
    expect(JSON.parse(ctx.doPost({ postData: { contents: 'not json' } }).getContent()).error).toBe('bad_json');
  });

  it('full flow: profile → open a pack → ledger, with server-side odds', () => {
    return (async () => {
      const u = await newVerifiedUser('sim');
      const username = `sim_${Date.now().toString(36).slice(-6)}`;
      const created = post({ path: '/api/account/profile', body: { username, smsConsent: true, termsAccepted: true }, token: u.idToken, ua: 'sim' });
      expect(created.success).toBe(true);
      const before = calls;
      const opened = post({ path: '/api/packs/ps5-pro/open', body: { qty: 1, requestId: randomUUID().replace(/-/g, '') }, token: u.idToken });
      expect(opened.success).toBe(true);
      expect(opened.data.openings).toHaveLength(1);
      console.log(`open pack: ${calls - before} Firestore/Auth HTTP calls`);
      const led = post({ path: '/api/account/ledger', token: u.idToken });
      expect(led.data.entries.some((e: { delta: number }) => e.delta === -100)).toBe(true);
      // The demo route must work signed-out and be keyed by the client id (Apps Script has no IP).
      expect(post({ path: '/api/packs/ps5-pro/demo', body: { qty: 5 }, client: 'abc' }).data.openings).toHaveLength(5);
    })();
  });
});
