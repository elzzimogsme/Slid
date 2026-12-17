/**
 * Runs the BUILT Apps Script bundle (gas/dist/Code.js) inside a bare V8 context that has only what Apps Script
 * has (no Buffer, URL, TextEncoder, process, fetch, timers). UrlFetchApp is a *synchronous* HTTP call (curl),
 * exactly like the real thing, against the Firebase emulators. This proves doPost() really completes
 * synchronously through the SyncPromise shim and that nothing in the bundle needs Node.
 */
import { describe, expect, it, beforeAll } from 'vitest';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import { createGasContext } from '../dev/runtime.mjs';
import { newVerifiedUser } from '../../tests/helpers/authEmulator';

let calls = 0;

let ctx: any;
let post: (rpc: Record<string, unknown> | string) => any;

beforeAll(() => {
  ({ ctx, post } = createGasContext(undefined, () => void calls++));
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
    expect(post('not json').error).toBe('bad_json');
  });

  it('full flow: profile → open a pack → ledger, with server-side odds', () => {
    return (async () => {
      const u = await newVerifiedUser('sim');
      const username = `sim_${Date.now().toString(36).slice(-6)}`;
      const created = post({ path: '/api/account/profile', body: { username, termsAccepted: true }, token: u.idToken, ua: 'sim' });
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

  it('editor functions previewPackSync / runPackSync add a pack missing from a live database', async () => {
    const { adminDb } = await import('@/lib/server/admin');
    const ref = adminDb().collection('packs').doc('nintendo-switch-2');
    const original = (await ref.get()).data()!;
    await ref.delete();
    try {
      const preview = vm.runInContext('previewPackSync()', ctx);
      expect(preview).toContain('Will add Nintendo Switch 2');
      expect((await ref.get()).exists).toBe(false);
      expect(vm.runInContext('runPackSync()', ctx)).toContain('Added Nintendo Switch 2');
      expect((await ref.get()).data()!.published).toBe(true);
      expect(vm.runInContext('previewPackSync()', ctx)).toContain('Nothing to do');
    } finally {
      await ref.set(original);
    }
  });
});
