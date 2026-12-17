/**
 * Firebase ID-token verification without the Admin SDK.
 *  - Production: RS256 signature verified against Google's published securetoken keys (BigInt modular
 *    exponentiation – the public exponent is 65537, so this is cheap), then the standard claim checks.
 *  - Emulator only (FIREBASE_AUTH_EMULATOR_HOST set): the Auth emulator issues unsigned tokens, which are
 *    accepted ONLY in that mode. In production an unsigned token is rejected.
 *  - checkRevoked mirrors the Admin SDK: the user's `validSince` is read from Identity Toolkit.
 */
import { platform } from './platform';
import { authHeader, emulators, projectId } from './google-auth';
import { b64decode, utf8decode, utf8encode, toHex } from './bytes';

export interface DecodedIdToken {
  uid: string;
  sub: string;
  aud: string;
  iss: string;
  iat: number;
  exp: number;
  auth_time: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  firebase: { sign_in_provider?: string; sign_in_second_factor?: string; identities?: Record<string, unknown>; [k: string]: unknown };
  [claim: string]: any;
}

class AuthError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const SHA256_PREFIX = '3031300d060960864801650304020105000420';

function modPow(base: bigint, exp: bigint, mod: bigint) {
  let r = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp & 1n) r = (r * base) % mod;
    base = (base * base) % mod;
    exp >>= 1n;
  }
  return r;
}
const toBig = (b: Uint8Array) => BigInt('0x' + (toHex(b) || '0'));

async function publicKey(kid: string): Promise<{ n: string; e: string }> {
  const p = platform();
  const load = async (): Promise<{ keys: { kid: string; n: string; e: string }[] }> => {
    const res = await p.fetch({ url: JWK_URL, method: 'GET' });
    if (res.status !== 200) throw new AuthError('auth/internal-error', 'Could not load Google signing keys.');
    p.cacheSet('slid:jwks', res.text, 3600);
    return JSON.parse(res.text);
  };
  let jwks = p.cacheGet('slid:jwks') ? JSON.parse(p.cacheGet('slid:jwks')!) : await load();
  let key = jwks.keys.find((k: { kid: string }) => k.kid === kid);
  if (!key) key = (await load()).keys.find((k) => k.kid === kid);
  if (!key) throw new AuthError('auth/argument-error', 'Unknown signing key.');
  return key;
}

async function verifySignature(header: string, payload: string, sig: Uint8Array, kid: string) {
  const key = await publicKey(kid);
  const n = toBig(b64decode(key.n));
  const e = toBig(b64decode(key.e));
  const k = Math.ceil(n.toString(16).length / 2);
  const s = toBig(sig);
  if (s >= n) throw new AuthError('auth/argument-error', 'Bad signature.');
  const em = modPow(s, e, n).toString(16).padStart(k * 2, '0');
  const hash = toHex(platform().sha256(`${header}.${payload}`));
  const tail = '00' + SHA256_PREFIX + hash;
  const expected = '0001' + 'ff'.repeat(k - 2 - tail.length / 2 - 1) + tail;
  if (em.length !== expected.length) throw new AuthError('auth/argument-error', 'Bad signature.');
  let diff = 0;
  for (let i = 0; i < em.length; i++) diff |= em.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff) throw new AuthError('auth/argument-error', 'Bad signature.');
}

function identityBase() {
  const host = emulators.auth();
  return host ? `http://${host}/identitytoolkit.googleapis.com/v1` : 'https://identitytoolkit.googleapis.com/v1';
}
async function itk(path: string, body: unknown) {
  const res = await platform().fetch({
    url: `${identityBase()}/projects/${projectId()}${path}`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeader(emulators.auth())) },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: res.text ? JSON.parse(res.text) : {} };
}

export class AdminAuth {
  async verifyIdToken(idToken: string, checkRevoked = false): Promise<DecodedIdToken> {
    const parts = idToken.split('.');
    if (parts.length !== 3) throw new AuthError('auth/argument-error', 'Malformed token.');
    let header: { alg?: string; kid?: string };
    let claims: DecodedIdToken;
    try {
      header = JSON.parse(utf8decode(b64decode(parts[0])));
      claims = JSON.parse(utf8decode(b64decode(parts[1])));
    } catch {
      throw new AuthError('auth/argument-error', 'Malformed token.');
    }
    const emulated = !!emulators.auth();
    if (header.alg === 'none') {
      if (!emulated) throw new AuthError('auth/argument-error', 'Unsigned tokens are not accepted.');
    } else {
      if (header.alg !== 'RS256' || !header.kid) throw new AuthError('auth/argument-error', 'Unsupported token algorithm.');
      await verifySignature(parts[0], parts[1], b64decode(parts[2]), header.kid);
    }
    const now = Math.floor(Date.now() / 1000);
    const pid = projectId();
    if (claims.aud !== pid) throw new AuthError('auth/argument-error', 'Token audience mismatch.');
    if (claims.iss !== `https://securetoken.google.com/${pid}`) throw new AuthError('auth/argument-error', 'Token issuer mismatch.');
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw new AuthError('auth/argument-error', 'Bad subject.');
    if (!(claims.exp > now)) throw new AuthError('auth/id-token-expired', 'Token expired.');
    if (claims.iat > now + 300 || claims.auth_time > now + 300) throw new AuthError('auth/argument-error', 'Token issued in the future.');
    claims.uid = claims.sub;
    if (checkRevoked) {
      const { json } = await itk('/accounts:lookup', { localId: [claims.uid] });
      const user = json.users?.[0];
      if (!user) throw new AuthError('auth/user-not-found', 'User not found.');
      if (user.disabled) throw new AuthError('auth/user-disabled', 'User disabled.');
      if (user.validSince && claims.auth_time < Number(user.validSince)) throw new AuthError('auth/id-token-revoked', 'Token revoked.');
    }
    return claims;
  }
  async revokeRefreshTokens(uid: string) {
    const { status } = await itk('/accounts:update', { localId: uid, validSince: String(Math.floor(Date.now() / 1000)) });
    if (status >= 400) throw new AuthError('auth/internal-error', 'Could not revoke sessions.');
  }
  async setCustomUserClaims(uid: string, claims: Record<string, unknown> | null) {
    const { status } = await itk('/accounts:update', { localId: uid, customAttributes: JSON.stringify(claims ?? {}) });
    if (status >= 400) throw new AuthError('auth/internal-error', 'Could not set custom claims.');
  }
  async deleteUser(uid: string) {
    const { status } = await itk('/accounts:delete', { localId: uid });
    if (status >= 400) throw new AuthError('auth/user-not-found', 'Could not delete the auth user.');
  }
}
export const utf8 = utf8encode;
