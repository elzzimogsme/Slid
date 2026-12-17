'use client';
import { asset } from '@/lib/client/assets';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  GoogleAuthProvider, PhoneAuthProvider, PhoneMultiFactorGenerator, RecaptchaVerifier, getMultiFactorResolver, getRedirectResult, multiFactor,
  reauthenticateWithPopup, signInWithPopup, signInWithRedirect, type MultiFactorResolver, type PhoneMultiFactorInfo,
} from 'firebase/auth';
import { AlertTriangle, ArrowLeft, Check, KeyRound, Loader2, LockKeyhole, MessageSquareText, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { Avatar, Button, Input, Select, cn, useDebounced } from '@/components/ui';
import { OtpInput } from '@/components/auth/OtpInput';
import { clientAuth, USE_EMULATORS } from '@/lib/client/firebase';
import { api, errMsg } from '@/lib/client/api';
import { COUNTRIES, authCode, authMessage, maskPhone, toE164 } from '@/lib/client/authErrors';
import { sfx } from '@/lib/client/sound';

type Step = 'start' | 'mfa-choose' | 'mfa-code' | 'enroll-phone' | 'enroll-code' | 'profile' | 'reauth' | 'stale';
const RESEND_SECONDS = 30;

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
  const labels = ['Google', 'SMS', 'Profile'];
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

function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, () => setLeft(RESEND_SECONDS)] as const;
}

export function AuthFlow() {
  const { status, user, missing, refresh, signOut, me } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<Step>('start');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);
  const [hint, setHint] = useState<PhoneMultiFactorInfo | null>(null);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [country, setCountry] = useState('US');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [left, startCountdown] = useCountdown();
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const recaptchaHost = useRef<HTMLDivElement>(null);
  const resolvingRef = useRef(false);
  const [syncTick, setSyncTick] = useState(0);

  // ---------------------------------------------------------------- state sync with AuthProvider
  useEffect(() => {
    if (resolvingRef.current) return;
    if (status === 'ready') {
      router.replace(nextUrl());
    } else if (status === 'needs-profile') setStep('profile');
    else if (status === 'needs-mfa' && user) {
      // Signed in with Google but this session has no SMS second factor.
      if (multiFactor(user).enrolledFactors.length > 0) setStep('stale');
      else setStep((s) => (s === 'enroll-code' || s === 'reauth' ? s : 'enroll-phone'));
    } else if (status === 'signed-out') setStep((s) => (s === 'mfa-code' || s === 'mfa-choose' ? s : 'start'));
  }, [status, user, router, syncTick]);

  // Finish a redirect-based Google sign-in (used when pop-ups are blocked).
  useEffect(() => {
    if (missing.length) return;
    getRedirectResult(clientAuth()).catch((e) => handleGoogleError(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const freshVerifier = useCallback(() => {
    try {
      verifier.current?.clear();
    } catch {}
    verifier.current = null;
    const host = recaptchaHost.current!;
    host.innerHTML = '';
    const el = document.createElement('div');
    host.appendChild(el);
    verifier.current = new RecaptchaVerifier(clientAuth(), el, { size: 'invisible' });
    return verifier.current;
  }, []);

  useEffect(
    () => () => {
      try {
        verifier.current?.clear();
      } catch {}
    },
    [],
  );

  // ---------------------------------------------------------------- Google
  async function handleGoogleError(e: unknown) {
    if (authCode(e) === 'auth/multi-factor-auth-required') {
      const r = getMultiFactorResolver(clientAuth(), e as Parameters<typeof getMultiFactorResolver>[1]);
      const phones = r.hints.filter((h) => h.factorId === PhoneMultiFactorGenerator.FACTOR_ID) as PhoneMultiFactorInfo[];
      if (!phones.length) {
        setError('Your account uses a second factor slid does not support. Contact support.');
        return;
      }
      resolvingRef.current = true;
      setResolver(r);
      if (phones.length === 1) await sendSignInCode(r, phones[0]);
      else setStep('mfa-choose');
      return;
    }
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
    } catch (e) {
      if (authCode(e) === 'auth/popup-blocked') {
        await signInWithRedirect(clientAuth(), provider);
        return;
      }
      await handleGoogleError(e);
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------- MFA sign-in
  async function sendSignInCode(r: MultiFactorResolver, h: PhoneMultiFactorInfo) {
    setError(null);
    setBusy(true);
    setHint(h);
    try {
      const id = await new PhoneAuthProvider(clientAuth()).verifyPhoneNumber({ multiFactorHint: h, session: r.session }, freshVerifier());
      // Only reached when Firebase accepted the request.
      setVerificationId(id);
      setSentTo(h.phoneNumber);
      setCode('');
      setCodeError(false);
      startCountdown();
      setStep('mfa-code');
      sfx.notify();
    } catch (e) {
      setVerificationId(null);
      setError(authMessage(e));
      setStep(step === 'mfa-code' ? 'mfa-code' : 'start');
    } finally {
      setBusy(false);
    }
  }

  async function verifySignIn(c = code) {
    if (!resolver || !verificationId || c.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const cred = PhoneAuthProvider.credential(verificationId, c);
      await resolver.resolveSignIn(PhoneMultiFactorGenerator.assertion(cred));
      sfx.success();
      await recordSession();
      resolvingRef.current = false;
      await refresh();
      setSyncTick((t) => t + 1);
    } catch (e) {
      setCodeError(true);
      sfx.error();
      setError(authMessage(e));
      if (authCode(e) === 'auth/code-expired' || authCode(e) === 'auth/session-expired') setVerificationId(null);
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------- MFA enrollment (first sign-in)
  async function sendEnrollCode() {
    setError(null);
    const e164 = toE164(COUNTRIES.find((c) => c.code === country)?.dial ?? '1', phone);
    if (!e164) return setError('Enter a valid mobile number for the selected country.');
    if (!consent) return setError('Please agree to receive verification codes by SMS.');
    const u = clientAuth().currentUser;
    if (!u) return setStep('start');
    setBusy(true);
    try {
      const session = await multiFactor(u).getSession();
      const id = await new PhoneAuthProvider(clientAuth()).verifyPhoneNumber({ phoneNumber: e164, session }, freshVerifier());
      setVerificationId(id);
      setSentTo(e164);
      setCode('');
      setCodeError(false);
      startCountdown();
      setStep('enroll-code');
      sfx.notify();
    } catch (e) {
      setVerificationId(null);
      if (authCode(e) === 'auth/requires-recent-login') setStep('reauth');
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function verifyEnroll(c = code) {
    const u = clientAuth().currentUser;
    if (!u || !verificationId || c.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const cred = PhoneAuthProvider.credential(verificationId, c);
      await multiFactor(u).enroll(PhoneMultiFactorGenerator.assertion(cred), 'Mobile');
      await u.getIdToken(true);
      sfx.success();
      await recordSession();
      await refresh();
    } catch (e) {
      if (authCode(e) === 'auth/requires-recent-login') setStep('reauth');
      else setCodeError(true);
      sfx.error();
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function reauth() {
    const u = clientAuth().currentUser;
    if (!u) return setStep('start');
    setBusy(true);
    setError(null);
    try {
      await reauthenticateWithPopup(u, new GoogleAuthProvider());
      setStep('enroll-phone');
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function recordSession() {
    try {
      await api('/api/account/session', { method: 'POST', body: {} });
    } catch {
      /* login activity is best-effort */
    }
  }

  // ---------------------------------------------------------------- Render
  const stepIndex = step === 'start' ? 0 : step === 'profile' ? 2 : 1;

  if (missing.length) {
    return (
      <Shell>
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-warn" />
          <div>
            <h1 className="text-xl font-bold">Sign-in isn’t configured</h1>
            <p className="mt-2 text-sm text-muted">This deployment is missing its Firebase configuration, so secure sign-in is unavailable. slid never falls back to a fake or demo login.</p>
            <p className="mt-3 text-sm text-muted">Missing environment variables:</p>
            <ul className="mt-2 space-y-1 font-mono text-xs text-warn">
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted">Site owner: follow “Firebase setup” in the README, then redeploy.</p>
          </div>
        </div>
      </Shell>
    );
  }

  if (status === 'loading' || (status === 'ready' && !resolvingRef.current)) {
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
      <Steps current={stepIndex} />
      <div ref={recaptchaHost} aria-hidden />
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
          {step === 'start' && (
            <div>
              <h1 className="text-2xl font-bold">Welcome to slid</h1>
              <p className="mt-2 text-sm text-muted">Sign in with Google, then verify with a code sent to your phone. Every new sign-in requires both steps.</p>
              <div className="mt-7 space-y-4">
                <Button variant="secondary" size="lg" className="w-full !bg-white !text-[#1f1f1f] hover:!bg-white/90" onClick={google} loading={busy}>
                  {!busy && <GoogleG />}
                  Continue with Google
                </Button>
                <Err msg={error} />
              </div>
              <ul className="mt-8 space-y-3 text-[13px] text-muted">
                <li className="flex gap-3">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-lime" /> Two-step sign-in with SMS verification protects your collection.
                </li>
                <li className="flex gap-3">
                  <LockKeyhole className="h-4 w-4 shrink-0 text-lime" /> We never show your email or phone number to other players.
                </li>
                <li className="flex gap-3">
                  <KeyRound className="h-4 w-4 shrink-0 text-lime" /> slid will never ask you for your verification code. Don’t share it with anyone.
                </li>
              </ul>
            </div>
          )}

          {step === 'mfa-choose' && resolver && (
            <div>
              <h1 className="text-2xl font-bold">Choose a phone</h1>
              <p className="mt-2 text-sm text-muted">Where should we send your verification code?</p>
              <div className="mt-6 space-y-2">
                {(resolver.hints as PhoneMultiFactorInfo[]).map((h) => (
                  <button key={h.uid} onClick={() => sendSignInCode(resolver, h)} disabled={busy} className="flex w-full items-center gap-3 rounded-xl border border-line bg-ink p-3.5 text-left transition-colors hover:border-lime/50">
                    <Smartphone className="h-5 w-5 text-lime" />
                    <span className="font-medium">{h.displayName || 'Phone'}</span>
                    <span className="ml-auto text-sm text-muted">{h.phoneNumber}</span>
                  </button>
                ))}
              </div>
              <Err msg={error} />
            </div>
          )}

          {(step === 'mfa-code' || step === 'enroll-code') && (
            <div>
              <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-lime/10">
                <MessageSquareText className="h-6 w-6 text-lime" />
              </div>
              <h1 className="text-2xl font-bold">Enter your code</h1>
              <p className="mt-2 text-sm text-muted">
                {verificationId ? (
                  <>
                    We sent a 6-digit code to <span className="font-semibold text-white">{step === 'mfa-code' ? hint?.phoneNumber ?? maskPhone(sentTo) : maskPhone(sentTo)}</span>. It expires in a few minutes.
                  </>
                ) : (
                  'Request a new code to continue.'
                )}
              </p>
              {USE_EMULATORS && <p className="mt-2 rounded-lg bg-sky/10 px-3 py-2 text-xs text-sky">Local emulator: no real SMS is sent. Read the code from the Firebase Emulator UI (Auth → verification codes).</p>}
              <div className="mt-7">
                <OtpInput
                  value={code}
                  disabled={busy || !verificationId}
                  error={codeError}
                  onChange={(v) => {
                    setCode(v);
                    setCodeError(false);
                  }}
                  onComplete={(v) => (step === 'mfa-code' ? verifySignIn(v) : verifyEnroll(v))}
                />
              </div>
              <div className="mt-5 space-y-3">
                <Err msg={error} />
                <Button variant="primary" size="lg" className="w-full" loading={busy} disabled={code.length !== 6 || !verificationId} onClick={() => (step === 'mfa-code' ? verifySignIn() : verifyEnroll())}>
                  Verify
                </Button>
              </div>
              <div className="mt-5 flex items-center justify-between text-sm">
                {step === 'enroll-code' ? (
                  <button
                    className="flex items-center gap-1.5 text-muted hover:text-white"
                    onClick={() => {
                      setStep('enroll-phone');
                      setError(null);
                      setVerificationId(null);
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" /> Change number
                  </button>
                ) : (
                  <Link href="/support?to=lost-phone" className="text-muted hover:text-white">
                    Lost access to this phone?
                  </Link>
                )}
                <button
                  disabled={left > 0 || busy}
                  onClick={() => (step === 'mfa-code' && resolver && hint ? sendSignInCode(resolver, hint) : sendEnrollCode())}
                  className="font-medium text-lime disabled:text-muted"
                >
                  {left > 0 ? `Resend in ${left}s` : 'Resend code'}
                </button>
              </div>
              {step === 'mfa-code' && (
                <button
                  className="mt-6 w-full text-center text-xs text-muted hover:text-white"
                  onClick={() => {
                    resolvingRef.current = false;
                    setResolver(null);
                    setStep('start');
                    setError(null);
                  }}
                >
                  Use a different Google account
                </button>
              )}
            </div>
          )}

          {step === 'enroll-phone' && (
            <div>
              <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-lime/10">
                <Smartphone className="h-6 w-6 text-lime" />
              </div>
              <h1 className="text-2xl font-bold">Secure your account</h1>
              <p className="mt-2 text-sm text-muted">
                Signed in as <span className="text-white">{maskEmail(user?.email)}</span>. Add a mobile number — you’ll enter a code sent by SMS each time you sign in.
              </p>
              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendEnrollCode();
                }}
              >
                <div className="flex gap-2">
                  <Select value={country} onChange={(e) => setCountry(e.target.value)} className="w-[132px] shrink-0" aria-label="Country code">
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} +{c.dial}
                      </option>
                    ))}
                  </Select>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="Mobile number" aria-label="Mobile number" className="flex-1" />
                </div>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-ink/60 p-3.5 text-[12.5px] leading-relaxed text-muted">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#b7f532]" />
                  <span>
                    I agree to receive one-time verification codes from slid by SMS at this number for sign-in and account security. Message and data rates may apply. Message frequency depends on how often you sign in. slid will not send marketing texts. See our{' '}
                    <Link href="/legal/privacy" target="_blank" className="text-lime underline-offset-2 hover:underline">
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>
                <Err msg={error} />
                <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} disabled={!phone || !consent}>
                  Send code
                </Button>
              </form>
              <button onClick={() => signOut()} className="mt-5 w-full text-center text-xs text-muted hover:text-white">
                Sign out and use a different account
              </button>
            </div>
          )}

          {step === 'reauth' && (
            <div>
              <h1 className="text-2xl font-bold">Confirm it’s you</h1>
              <p className="mt-2 text-sm text-muted">For your security, sign in with Google again before adding a phone number.</p>
              <div className="mt-6 space-y-4">
                <Button variant="secondary" size="lg" className="w-full !bg-white !text-[#1f1f1f]" onClick={reauth} loading={busy}>
                  {!busy && <GoogleG />} Continue with Google
                </Button>
                <Err msg={error} />
              </div>
            </div>
          )}

          {step === 'stale' && (
            <div>
              <h1 className="text-2xl font-bold">Verify again</h1>
              <p className="mt-2 text-sm text-muted">Your account has SMS verification enabled, but this session hasn’t completed it. Sign in again to receive a code.</p>
              <Button variant="primary" size="lg" className="mt-6 w-full" onClick={() => signOut()}>
                Sign in again
              </Button>
            </div>
          )}

          {step === 'profile' && <ProfileStep suggested={me?.suggestedName} onDone={refresh} />}
        </motion.div>
      </AnimatePresence>
    </Shell>
  );
}

function maskEmail(e: string | null | undefined) {
  if (!e) return 'your Google account';
  const [n, d] = e.split('@');
  return `${n.slice(0, 2)}${'•'.repeat(Math.max(2, n.length - 2))}@${d}`;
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
      await api('/api/account/profile', { method: 'POST', body: { username, avatar, smsConsent: true, termsAccepted: terms } });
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
            <img src={asset('/packs/lambo.svg')} alt="" className="relative z-0 w-48 -rotate-12 translate-x-10 opacity-80 animate-float [animation-delay:-2s]" />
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
