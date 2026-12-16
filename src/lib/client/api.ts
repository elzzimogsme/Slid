'use client';
import { clientAuth } from './firebase';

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

/**
 * Calls the slid API with the current Firebase ID token. The server re-verifies everything:
 * nothing the browser sends (balances, ownership, prices, outcomes) is trusted.
 */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; auth?: boolean; retry?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = (() => {
    try {
      return clientAuth().currentUser;
    } catch {
      return null;
    }
  })();
  if (user && opts.auth !== false) headers.Authorization = `Bearer ${await user.getIdToken()}`;
  let res: Response;
  try {
    res = await fetch(path, { method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'), headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, cache: 'no-store' });
  } catch {
    throw new ApiError('offline', navigator.onLine ? 'Could not reach slid. Check your connection and try again.' : 'You appear to be offline.');
  }
  let json: { success: boolean; data?: T; error?: string; message?: string };
  try {
    json = await res.json();
  } catch {
    throw new ApiError('bad_response', 'Unexpected response from the server.', res.status);
  }
  if (json.success) return json.data as T;
  const code = json.error ?? 'error';
  if (code === 'token_expired' && user && opts.retry !== false) {
    await user.getIdToken(true);
    return api<T>(path, { ...opts, retry: false });
  }
  if (['session_revoked', 'account_suspended', 'account_deleted', 'mfa_required', 'profile_required'].includes(code)) {
    sessionListeners.forEach((l) => l(code));
  }
  throw new ApiError(code, json.message ?? 'Something went wrong.', res.status);
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong.';
}
