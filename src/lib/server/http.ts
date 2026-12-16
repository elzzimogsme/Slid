import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, type DocumentData, type Transaction } from 'firebase-admin/firestore';
import { z, ZodError, type ZodType } from 'zod';
import { adminAuth, adminDb, ConfigError } from './admin';

/** Response shape kept identical to the original Apps Script API: { success, data, message } / { success, error, message }. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const fail = (status: number, code: string, message: string) => new ApiError(status, code, message);

export interface UserDoc extends DocumentData {
  uid: string;
  username: string;
  coins: number;
  status: 'active' | 'suspended' | 'deleted';
  marketRestricted?: boolean;
  createdAt: FirebaseFirestore.Timestamp;
}

export interface AuthCtx {
  uid: string;
  token: DecodedIdToken;
  isAdmin: boolean;
  user: UserDoc | null;
}

type AuthMode = 'none' | 'optional' | 'required' | 'admin';

interface RouteOpts<S extends ZodType | undefined> {
  auth?: AuthMode;
  /** Allow an MFA-verified user who has not finished creating their profile. */
  allowNoProfile?: boolean;
  body?: S;
}

type Handler<S extends ZodType | undefined> = (args: {
  req: NextRequest;
  ctx: AuthCtx | null;
  body: S extends ZodType ? z.infer<S> : undefined;
  params: Record<string, string>;
  url: URL;
}) => Promise<unknown>;

export function route<S extends ZodType | undefined = undefined>(opts: RouteOpts<S>, handler: Handler<S>) {
  return async (req: NextRequest, context: { params: Promise<Record<string, string>> }) => {
    try {
      const params = (await context?.params) ?? {};
      const mode = opts.auth ?? 'required';
      const ctx = mode === 'none' ? null : await authenticate(req, mode, !!opts.allowNoProfile);
      let body: unknown = undefined;
      if (opts.body) {
        let raw: unknown;
        try {
          raw = await req.json();
        } catch {
          throw fail(400, 'bad_json', 'Request body must be JSON.');
        }
        body = opts.body.parse(raw);
      }
      const data = await handler({ req, ctx, body: body as never, params, url: new URL(req.url) });
      return NextResponse.json({ success: true, data: data ?? {}, message: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ success: false, error: err.code, message: err.message }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    return NextResponse.json(
      { success: false, error: 'invalid_input', message: issue ? `${issue.path.join('.') || 'input'}: ${issue.message}` : 'Invalid input' },
      { status: 400 },
    );
  }
  if (err instanceof ConfigError) {
    return NextResponse.json({ success: false, error: 'server_not_configured', message: err.message }, { status: 503 });
  }
  console.error('[api] unhandled error', err);
  try {
    adminDb().collection('errorLogs').add({ message: String((err as Error)?.message ?? err).slice(0, 500), stack: String((err as Error)?.stack ?? '').slice(0, 2000), at: new Date() }).catch(() => {});
  } catch {}
  return NextResponse.json({ success: false, error: 'server', message: 'Something went wrong on our side. Please try again.' }, { status: 500 });
}

async function authenticate(req: NextRequest, mode: AuthMode, allowNoProfile: boolean): Promise<AuthCtx | null> {
  const header = req.headers.get('authorization') || '';
  const idToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!idToken) {
    if (mode === 'optional') return null;
    throw fail(401, 'not_signed_in', 'Sign in to continue.');
  }
  let token: DecodedIdToken;
  try {
    // checkRevoked=true so "sign out of all sessions" and suspensions take effect immediately.
    token = await adminAuth().verifyIdToken(idToken, true);
  } catch (e) {
    const code = (e as { code?: string }).code || '';
    if (mode === 'optional') return null;
    if (code.includes('revoked')) throw fail(401, 'session_revoked', 'Your session was signed out. Please sign in again.');
    if (code.includes('expired')) throw fail(401, 'token_expired', 'Your session expired. Please sign in again.');
    if (e instanceof ConfigError) throw e;
    throw fail(401, 'invalid_token', 'Invalid session. Please sign in again.');
  }
  if (token.firebase?.sign_in_provider !== 'google.com') {
    throw fail(403, 'google_required', 'slid accounts sign in with Google.');
  }
  // Mandatory second factor: the token must come from a sign-in completed with SMS MFA.
  if (token.firebase?.sign_in_second_factor !== 'phone') {
    throw fail(403, 'mfa_required', 'Verify your phone number to continue.');
  }
  const snap = await adminDb().collection('users').doc(token.uid).get();
  const user = snap.exists ? (snap.data() as UserDoc) : null;
  if (!user && !allowNoProfile) throw fail(403, 'profile_required', 'Finish creating your profile to continue.');
  if (user?.status === 'suspended') throw fail(403, 'account_suspended', 'This account is suspended. Contact support@slid.gg if you think this is a mistake.');
  if (user?.status === 'deleted') throw fail(403, 'account_deleted', 'This account was deleted.');
  const isAdmin = token.admin === true;
  if (mode === 'admin' && !isAdmin) throw fail(403, 'forbidden', 'Administrator access required.');
  if (user) touchPresence(token.uid, user);
  return { uid: token.uid, token, isAdmin, user };
}

const lastTouch = new Map<string, number>();
function touchPresence(uid: string, user: UserDoc) {
  const now = Date.now();
  if ((lastTouch.get(uid) ?? 0) > now - 60_000) return;
  lastTouch.set(uid, now);
  if (lastTouch.size > 5000) lastTouch.clear();
  adminDb().collection('profiles').doc(uid).set({ lastSeen: FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
  void user;
}

// --------------------------------------------------------------------------------------------
// Rate limiting: fixed windows stored in Firestore so limits hold across serverless instances.
// --------------------------------------------------------------------------------------------
const memoryHits = new Map<string, { n: number; t: number }>();

export async function rateLimit(key: string, limit: number, windowSec: number, message = 'You are doing that too often. Please slow down.') {
  const now = Date.now();
  const m = memoryHits.get(key);
  if (m && now - m.t < windowSec * 1000 && m.n >= limit) throw fail(429, 'rate_limited', message);
  const windowStart = Math.floor(now / (windowSec * 1000));
  const ref = adminDb().collection('rateLimits').doc(`${key.replace(/\//g, '_')}_${windowStart}`);
  const count = await adminDb().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const n = (s.exists ? (s.data()!.n as number) : 0) + 1;
    tx.set(ref, { n, expiresAt: new Date((windowStart + 2) * windowSec * 1000) });
    return n;
  });
  memoryHits.set(key, { n: count, t: m && now - m.t < windowSec * 1000 ? m.t : now });
  if (memoryHits.size > 10000) memoryHits.clear();
  if (count > limit) throw fail(429, 'rate_limited', message);
}

// --------------------------------------------------------------------------------------------
// Idempotency: a client-generated requestId makes retries of the same action return the same
// result instead of charging twice.
// --------------------------------------------------------------------------------------------
export const RequestId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'requestId must be 8–64 url-safe characters');

export async function idempotent<T>(tx: Transaction, uid: string, requestId: string, scope: string) {
  const ref = adminDb().collection('idempotency').doc(`${uid}_${scope}_${requestId}`);
  const snap = await tx.get(ref);
  return {
    ref,
    previous: snap.exists ? (snap.data()!.result as T) : undefined,
    save: (result: T) => tx.set(ref, { uid, scope, result, at: FieldValue.serverTimestamp() }),
  };
}

export function p2pEnabled(): boolean {
  // Deliberate operator switch. Defaults to OFF; only an administrator changing the server
  // environment can enable user-to-user item/coin transfers. See README → "Legal feature flag".
  return process.env.SLID_ENABLE_P2P_TRANSFERS === 'true';
}

export function requireP2P() {
  if (!p2pEnabled()) {
    throw fail(
      403,
      'feature_disabled',
      'Player-to-player transfers are switched off during the beta while they are reviewed. You can still browse, list and plan trades.',
    );
  }
}

export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}
