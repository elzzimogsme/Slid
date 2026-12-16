'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onIdTokenChanged, signOut as fbSignOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { clientAuth, clientDb, missingConfig } from '@/lib/client/firebase';
import { api, onSessionProblem } from '@/lib/client/api';
import type { Me } from '@/lib/types';

/**
 * Auth state machine:
 *   loading → signed-out
 *           → needs-mfa      (Google sign-in done, SMS second factor not yet enrolled/verified)
 *           → needs-profile  (MFA verified, username not chosen yet)
 *           → ready
 * The server enforces the same rules independently; this only drives the UI.
 */
export type AuthStatus = 'loading' | 'config-error' | 'signed-out' | 'needs-mfa' | 'needs-profile' | 'ready' | 'suspended';

interface AuthCtx {
  status: AuthStatus;
  user: User | null;
  me: Me | null;
  coins: number | null;
  missing: string[];
  problem: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  setCoins: (n: number) => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [coins, setCoins] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const missing = useMemo(() => missingConfig(), []);
  const seq = useRef(0);

  const evaluate = useCallback(async (u: User | null) => {
    const n = ++seq.current;
    setUser(u);
    if (!u) {
      setMe(null);
      setCoins(null);
      setStatus('signed-out');
      return;
    }
    const token = await u.getIdTokenResult();
    if (n !== seq.current) return;
    if (token.signInSecondFactor !== 'phone') {
      setMe(null);
      setStatus('needs-mfa');
      return;
    }
    try {
      const data = await api<Me>('/api/me');
      if (n !== seq.current) return;
      setMe(data);
      setCoins(data.user?.coins ?? null);
      setStatus(data.needsProfile ? 'needs-profile' : 'ready');
      setProblem(null);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'account_suspended') setStatus('suspended');
      else if (code === 'session_revoked' || code === 'invalid_token') {
        await fbSignOut(clientAuth());
      } else {
        setProblem((e as Error).message);
        setStatus('signed-out');
      }
    }
  }, []);

  useEffect(() => {
    if (missing.length) {
      setStatus('config-error');
      return;
    }
    const auth = clientAuth();
    return onIdTokenChanged(auth, (u) => void evaluate(u));
  }, [missing, evaluate]);

  // Live coin balance straight from the user's own document (read-only; Security Rules allow only the owner).
  useEffect(() => {
    if (status !== 'ready' || !user) return;
    return onSnapshot(
      doc(clientDb(), 'users', user.uid),
      (s) => {
        const c = s.data()?.coins;
        if (typeof c === 'number') setCoins(c);
      },
      () => {},
    );
  }, [status, user]);

  useEffect(
    () =>
      onSessionProblem((code) => {
        if (code === 'account_suspended') setStatus('suspended');
        else if (code === 'session_revoked') void fbSignOut(clientAuth());
        else if (code === 'mfa_required') setStatus('needs-mfa');
        else if (code === 'profile_required') setStatus('needs-profile');
      }),
    [],
  );

  const refresh = useCallback(async () => {
    const u = clientAuth().currentUser;
    if (u) await u.getIdToken(true);
    await evaluate(u);
  }, [evaluate]);

  const signOut = useCallback(async () => {
    await fbSignOut(clientAuth());
  }, []);

  const value = useMemo(() => ({ status, user, me, coins, missing, problem, refresh, signOut, setCoins }), [status, user, me, coins, missing, problem, refresh, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
