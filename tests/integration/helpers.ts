import { NextRequest } from 'next/server';
import { googleSignIn, mfaSignIn, newVerifiedUser } from '../helpers/authEmulator';

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<{ status: number; json(): Promise<any> }>;

export async function call(handler: Handler, opts: { method?: string; token?: string; body?: unknown; params?: Record<string, string>; url?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': 'vitest', 'x-forwarded-for': '203.0.113.7' };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const req = new NextRequest(opts.url ?? 'http://localhost/api/test', {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) });
  const json = await res.json();
  return { status: res.status, ok: json.success === true, data: json.data, error: json.error as string | undefined, message: json.message as string };
}

export const rid = () => crypto.randomUUID().replace(/-/g, '');

let n = 0;
/** Creates an MFA-verified user and a slid profile through the real API. */
export async function player(tag: string) {
  const u = await newVerifiedUser(tag);
  const { POST } = await import('@/app/api/account/profile/route');
  const username = `${tag.slice(0, 8)}_${Date.now().toString(36).slice(-5)}${n++}`.slice(0, 18);
  const r = await call(POST, { token: u.idToken, body: { username, smsConsent: true, termsAccepted: true } });
  if (!r.ok) throw new Error(`profile create failed: ${r.message}`);
  return { ...u, username, slidId: r.data.slidId as string };
}

/** Fresh Google + SMS sign-in for an existing user (e.g. to pick up new custom claims). */
export async function freshToken(sub: string) {
  const g = await googleSignIn(sub, `${sub}@example.com`);
  const f = await mfaSignIn(g);
  return f.idToken as string;
}
