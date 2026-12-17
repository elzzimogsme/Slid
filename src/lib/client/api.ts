'use client';
import { clientAuth } from './firebase';
import { rebase } from './assets';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

type Listener = (code: string) => void;
const sessionListeners = new Set<Listener>();
/** AuthProvider subscribes so revoked / suspended sessions are handled in one place. */
export function onSessionProblem(fn: Listener) {
  sessionListeners.add(fn);
  return () => {
    sessionListeners.delete(fn);
  };
}

export function newRequestId() {
  return (crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
}

const API_URL = import.meta.env.VITE_API_URL as string | undefined;

/** Random per-browser id. Apps Script cannot see IP addresses, so signed-out rate limits (demo opens) key on this. */
const clientId = (() => {
  try {
    let v = localStorage.getItem('slid:cid');
    if (!v) localStorage.setItem('slid:cid', (v = newRequestId()));
    return v;
  } catch {
    return newRequestId();
  }
})();

const publicCache = new Map<string, { at: number; p: Promise<unknown> }>();
const PUBLIC_TTL = 30_000;

/**
 * Calls the slid backend (a Google Apps Script web app) with the current Firebase ID token. The request is a
 * text/plain POST (a "simple" request, so no CORS pre-flight) carrying { path, method, body, token }.
 * The server re-verifies everything: nothing the browser sends (balances, ownership, prices, outcomes) is trusted.
 */
export function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; auth?: boolean; retry?: boolean } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? 'POST' : 'GET');
  // Signed-out reads (pack catalogue, leaderboards) are cached briefly: every Apps Script call costs ~1 s and quota.
  if (method === 'GET' && opts.auth === false) {
    const hit = publicCache.get(path);
    if (hit && Date.now() - hit.at < PUBLIC_TTL) return hit.p as Promise<T>;
    const p = call<T>(path, opts, method);
    publicCache.set(path, { at: Date.now(), p });
    p.catch(() => publicCache.delete(path));
    return p;
  }
  if (method !== 'GET') publicCache.clear();
  return call<T>(path, opts, method);
}

async function call<T>(path: string, opts: { body?: unknown; auth?: boolean; retry?: boolean }, method: string): Promise<T> {
  if (!API_URL) throw new ApiError('not_configured', 'The slid backend is not configured (VITE_API_URL is missing). See the README.');
  const user = (() => {
    try {
      return clientAuth().currentUser;
    } catch {
      return null;
    }
  })();
  const token = user && opts.auth !== false ? await user.getIdToken() : undefined;
  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ path, method, body: opts.body, token, ua: navigator.userAgent, client: clientId }),
    });
  } catch {
    throw new ApiError('offline', navigator.onLine ? 'Could not reach slid. Check your connection and try again.' : 'You appear to be offline.');
  }
  let json: { success: boolean; status?: number; data?: T; error?: string; message?: string };
  try {
    json = await res.json();
  } catch {
    throw new ApiError('bad_response', 'Unexpected response from the server.', res.status);
  }
  if (json.success) return rebase(json.data) as T;
  const code = json.error ?? 'error';
  if (code === 'token_expired' && user && opts.retry !== false) {
    await user.getIdToken(true);
    return call<T>(path, { ...opts, retry: false }, method);
  }
  if (['session_revoked', 'account_suspended', 'account_deleted', 'mfa_required', 'profile_required'].includes(code)) {
    sessionListeners.forEach((l) => l(code));
  }
  throw new ApiError(code, json.message ?? 'Something went wrong.', json.status ?? res.status);
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong.';
}
