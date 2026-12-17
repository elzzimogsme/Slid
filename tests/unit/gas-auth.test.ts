import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { AdminAuth } from '../../gas/src/auth';
import { nodePlatform } from '../../gas/src/node-platform';
import { setPlatform } from '../../gas/src/platform';
import { b64decode, b64encode, utf8decode, utf8encode } from '../../gas/src/bytes';
import { randomInt } from '../../gas/src/shims/crypto';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const PID = 'slid-test';
const enc = (o: unknown) => b64encode(utf8encode(JSON.stringify(o)), true);

function jwt(claims: Record<string, unknown>, opts: { alg?: string; key?: typeof privateKey } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = enc({ alg: opts.alg ?? 'RS256', kid: 'k1', typ: 'JWT' });
  const p = enc({ aud: PID, iss: `https://securetoken.google.com/${PID}`, sub: 'u1', iat: now, auth_time: now, exp: now + 3600, firebase: { sign_in_provider: 'google.com', sign_in_second_factor: 'phone' }, ...claims });
  const sig = opts.alg === 'none' ? '' : createSign('RSA-SHA256').update(`${h}.${p}`).sign(opts.key ?? privateKey).toString('base64url');
  return `${h}.${p}.${sig}`;
}

let lookup: unknown = { users: [{ localId: 'u1' }] };
const saved = { ...process.env };
beforeEach(() => {
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  delete process.env.FIRESTORE_EMULATOR_HOST;
  process.env.FIREBASE_PROJECT_ID = PID;
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: PID, client_email: 'x@y', private_key: 'unused' });
  lookup = { users: [{ localId: 'u1' }] };
  setPlatform({
    ...nodePlatform,
    cacheGet: () => null,
    async fetch(req) {
      if (req.url.includes('/jwk/')) return { status: 200, text: JSON.stringify({ keys: [jwk] }) };
      if (req.url.includes('oauth2')) return { status: 200, text: JSON.stringify({ access_token: 't', expires_in: 3600 }) };
      if (req.url.includes('accounts:lookup')) return { status: 200, text: JSON.stringify(lookup) };
      throw new Error('unexpected ' + req.url);
    },
    signRs256: () => new Uint8Array(256),
  });
});
afterEach(() => {
  process.env = { ...saved };
  setPlatform(nodePlatform);
});

describe('production ID-token verification (RS256 via BigInt)', () => {
  const auth = new AdminAuth();
  it('accepts a correctly signed token and exposes claims', async () => {
    const d = await auth.verifyIdToken(jwt({ admin: true }), true);
    expect(d.uid).toBe('u1');
    expect(d.admin).toBe(true);
    expect(d.firebase.sign_in_second_factor).toBe('phone');
  });
  it('rejects a tampered payload', async () => {
    const [h, p, s] = jwt({}).split('.');
    const forged = enc({ ...JSON.parse(utf8decode(b64decode(p))), sub: 'admin', admin: true });
    await expect(auth.verifyIdToken(`${h}.${forged}.${s}`)).rejects.toThrow();
  });
  it('rejects a token signed with a different key', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    await expect(auth.verifyIdToken(jwt({}, { key: other }))).rejects.toThrow();
  });
  it('rejects unsigned (alg none) tokens outside the emulator', async () => {
    await expect(auth.verifyIdToken(jwt({}, { alg: 'none' }))).rejects.toThrow(/Unsigned/);
  });
  it('rejects wrong audience, wrong issuer and expired tokens', async () => {
    await expect(auth.verifyIdToken(jwt({ aud: 'other' }))).rejects.toThrow();
    await expect(auth.verifyIdToken(jwt({ iss: 'https://evil' }))).rejects.toThrow();
    await expect(auth.verifyIdToken(jwt({ exp: 1 }))).rejects.toMatchObject({ code: 'auth/id-token-expired' });
  });
  it('honours revocation (validSince) and disabled users', async () => {
    lookup = { users: [{ localId: 'u1', validSince: String(Math.floor(Date.now() / 1000) + 60) }] };
    await expect(auth.verifyIdToken(jwt({}), true)).rejects.toMatchObject({ code: 'auth/id-token-revoked' });
    lookup = { users: [{ localId: 'u1', disabled: true }] };
    await expect(auth.verifyIdToken(jwt({}), true)).rejects.toMatchObject({ code: 'auth/user-disabled' });
    lookup = {};
    await expect(auth.verifyIdToken(jwt({}), true)).rejects.toMatchObject({ code: 'auth/user-not-found' });
  });
});

describe('byte helpers and randomInt', () => {
  it('round-trips base64 and utf-8', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'héllo 🎮 wörld']) expect(utf8decode(b64decode(b64encode(utf8encode(s))))).toBe(s);
  });
  it('randomInt stays in range and covers it', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const n = randomInt(0, 10);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(10);
      seen.add(n);
    }
    expect(seen.size).toBe(10);
  });
});
