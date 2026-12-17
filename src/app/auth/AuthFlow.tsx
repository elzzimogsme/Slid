'use client';
import { asset } from '@/lib/client/assets';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GoogleAuthProvider, getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { AlertTriangle, Check, KeyRound, Loader2, LockKeyhole, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { Avatar, Button, Input, cn, useDebounced } from '@/components/ui';
import { clientAuth } from '@/lib/client/firebase';
import { api, errMsg } from '@/lib/client/api';
import { authCode, authMessage } from '@/lib/client/authErrors';
import { sfx } from '@/lib/client/sound';

function nextUrl() {
  if (typeof window === 'undefined') return '/';
  const n = new URLSearchParams(routeSearch()).get('next');
  return n && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/auth') ? n : '/packs';
}


function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Steps({ current }: { current: number }) {
  const labels = ['Google', 'Profile'];
  return (
    <ol className="mb-7 flex items-center gap-2" aria-label="Sign-in progress">
      {labels.map((l, i) => (
        <li key={l} className="flex flex-1 items-center gap-2">
          <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold', i < current ? 'bg-lime text-ink' : i === current ? 'border border-lime text-lime' : 'border border-line text-muted')}>
            {i < current ? <Check className="h-3.5 w-3.5" /> : i + 1}
          </span>
          <span className={cn('text-xs font-medium', i <= current ? 'text-white' : 'text-muted')}>{l}</span>
          {i < labels.length - 1 && <span className={cn('h-px flex-1', i < current ? 'bg-lime/60' : 'bg-line')} />}
        </li>
      ))}
    </ol>
  );
}

function Err({ msg }: { msg: string | null }) {
  return (
    <AnimatePresence>
      {msg && (
        <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} role="alert" className="flex items-start gap-2 overflow-hidden rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-[13px] text-danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </motion.p>
      )}
    </AnimatePresence>
  );
}

export function AuthFlow() {
  const { status, missing, refresh, me } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Signed in and profile done → go where the player was headed.
  useEffect(() => {
    if (status === 'ready') router.replace(nextUrl());
  }, [status, router]);

  // Finish a redirect-based Google sign-in (used when pop-ups are blocked).
  useEffect(() => {
    if (missing.length) return;
    getRedirectResult(clientAuth()).catch((e) => handleGoogleError(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleGoogleError(e: unknown) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(authCode(e))) return;
    setError(authMessage(e));
  }

  async function google() {
    setError(null);
    setBusy(true);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(clientAuth(), provider);
      sfx.success();
      // Best-effort "recent sign-ins" record (the server ignores it until the profile exists).
      api('/api/account/session', { method: 'POST', body: {} }).catch(() => {});
    } catch (e) {
      if (authCode(e) === 'auth/popup-blocked') {
        await signInWithRedirect(clientAuth(), provider);
        return;
      }
      handleGoogleError(e);
    } finally {
      setBusy(false);
    }
  }

  const profile = status === 'needs-profile';

  if (missing.length) {
    return (
      <Shell>
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-warn" />
          <div>
            <h1 className="text-xl font-bold">Sign-in isn’t configured</h1>
            <p className="mt-2 text-sm text-muted">This deployment is missing its Firebase configuration, so sign-in is unavailable. slid never falls back to a fake or demo login.</p>
            <p className="mt-3 text-sm text-muted">Missing environment variables:</p>
            <ul className="mt-2 space-y-1 font-mono text-xs text-warn">
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted">Site owner: follow “Deploy for real” in the README, then rebuild.</p>
          </div>
        </div>
      </Shell>
    );
  }

  if (status === 'loading' || status === 'ready') {
    return (
      <Shell>
        <div className="grid place-items-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-lime" />
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Steps current={profile ? 1 : 0} />
      <AnimatePresence mode="wait">
        <motion.div key={profile ? 'profile' : 'start'} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
          {!profile ? (
            <div>
              <h1 className="text-2xl font-bold">Welcome to slid</h1>
              <p className="mt-2 text-sm text-muted">Sign in or sign up with your Google account. No passwords, no phone number.</p>
              <div className="mt-7 space-y-4">
                <Button variant="secondary" size="lg" className="w-full !bg-white !text-[#1f1f1f] hover:!bg-white/90" onClick={google} loading={busy}>
                  {!busy && <GoogleG />}
                  Continue with Google
                </Button>
                <Err msg={error} />
              </div>
              <ul className="mt-8 space-y-3 text-[13px] text-muted">
                <li className="flex gap-3">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-lime" /> Google handles your sign-in; slid never sees a password.
                </li>
                <li className="flex gap-3">
                  <LockKeyhole className="h-4 w-4 shrink-0 text-lime" /> We never show your email to other players.
                </li>
                <li className="flex gap-3">
                  <KeyRound className="h-4 w-4 shrink-0 text-lime" /> Slid Coins are free and have no cash value.
                </li>
              </ul>
            </div>
          ) : (
            <ProfileStep suggested={me?.suggestedName} onDone={refresh} />
          )}
        </motion.div>
      </AnimatePresence>
    </Shell>
  );
}

function ProfileStep({ suggested, onDone }: { suggested?: string; onDone: () => Promise<void> }) {
  const [username, setUsername] = useState(suggested ?? '');
  const [avail, setAvail] = useState<{ available: boolean; reason: string | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seeds = useRef(Array.from({ length: 8 }, () => Math.random().toString(36).slice(2, 10))).current;
  const [avatar, setAvatar] = useState(`gen:${seeds[0]}`);
  const debounced = useDebounced(username, 350);

  useEffect(() => {
    if (debounced.length < 3) {
      setAvail(null);
      return;
    }
    let off = false;
    setChecking(true);
    api<{ available: boolean; reason: string | null }>(`/api/account/username?name=${encodeURIComponent(debounced)}`)
      .then((r) => !off && setAvail(r))
      .catch(() => !off && setAvail(null))
      .finally(() => !off && setChecking(false));
    return () => {
      off = true;
    };
  }, [debounced]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/account/profile', { method: 'POST', body: { username, avatar, termsAccepted: terms } });
      sfx.questComplete();
      await onDone();
    } catch (e) {
      setError(errMsg(e));
      sfx.error();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Create your profile</h1>
      <p className="mt-2 text-sm text-muted">Pick a username and avatar. You’ll start with 1,000 Slid Coins (virtual, no cash value).</p>
      <div className="mt-6">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Avatar</p>
        <div className="flex flex-wrap gap-2">
          {seeds.map((s) => (
            <button key={s} onClick={() => setAvatar(`gen:${s}`)} className={cn('rounded-full p-0.5 transition-all', avatar === `gen:${s}` ? 'ring-2 ring-lime' : 'opacity-70 hover:opacity-100')} aria-label="Choose avatar">
              <Avatar src={`gen:${s}`} size={42} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5">
        <label htmlFor="uname" className="mb-2 block text-xs font-medium uppercase tracking-wider text-muted">
          Username
        </label>
        <div className="relative">
          <Input id="uname" value={username} onChange={(e) => setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 18))} placeholder="e.g. packhunter" autoComplete="off" className="pr-10" />
          <span className="absolute right-3 top-1/2 -translate-y-1/2">
            {checking ? <Loader2 className="h-4 w-4 animate-spin text-muted" /> : avail?.available ? <Check className="h-4 w-4 text-lime" /> : avail ? <X className="h-4 w-4 text-danger" /> : null}
          </span>
        </div>
        <p className={cn('mt-1.5 text-xs', avail && !avail.available ? 'text-danger' : 'text-muted')}>{avail && !avail.available ? avail.reason : '3–18 letters, numbers or underscores. You can change it once every 30 days.'}</p>
      </div>
      <label className="mt-5 flex cursor-pointer items-start gap-3 text-[13px] text-muted">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#b7f532]" />
        <span>
          I am at least 13 years old (or the minimum age in my country) and agree to the{' '}
          <Link href="/legal/terms" target="_blank" className="text-lime hover:underline">
            Terms
          </Link>
          ,{' '}
          <Link href="/legal/privacy" target="_blank" className="text-lime hover:underline">
            Privacy Policy
          </Link>{' '}
          and{' '}
          <Link href="/legal/community-guidelines" target="_blank" className="text-lime hover:underline">
            Community Guidelines
          </Link>
          .
        </span>
      </label>
      <div className="mt-5 space-y-3">
        <Err msg={error} />
        <Button variant="primary" size="lg" className="w-full" loading={busy} disabled={!terms || !avail?.available} onClick={submit}>
          Start collecting
        </Button>
      </div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-[calc(100dvh-4rem)] lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-line/60 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_40%,rgba(47,123,255,0.25),transparent_70%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(40%_30%_at_30%_80%,rgba(183,245,50,0.12),transparent_70%)]" />
        <div className="relative flex h-full flex-col items-center justify-center p-12">
          <div className="relative flex items-end">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset('/packs/lambo.webp')} alt="" className="relative z-0 w-48 -rotate-12 translate-x-10 opacity-80 animate-float [animation-delay:-2s]" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset('/packs/ps5-pro.webp')} alt="" className="relative z-10 w-60 animate-float drop-shadow-[0_30px_60px_rgba(47,123,255,0.45)]" />
          </div>
          <h2 className="mt-12 text-center text-4xl font-black tracking-tight">
            Open. Collect. <span className="text-lime">Flex.</span>
          </h2>
          <p className="mt-3 max-w-sm text-center text-muted">Published odds on every pack, real-time live opens, quests, leaderboards and a community of collectors.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] rounded-2xl border border-line bg-ink-2/90 p-6 shadow-2xl shadow-black/40 sm:p-8">{children}</div>
      </div>
    </div>
  );
}
