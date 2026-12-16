'use client';
import { useRef, useState } from 'react';
import {
  GoogleAuthProvider, PhoneAuthProvider, PhoneMultiFactorGenerator, RecaptchaVerifier, getMultiFactorResolver, multiFactor, reauthenticateWithPopup,
  type MultiFactorResolver, type PhoneMultiFactorInfo,
} from 'firebase/auth';
import { AlertTriangle, ShieldCheck, Smartphone } from 'lucide-react';
import { Button, Input, Modal, Select } from '@/components/ui';
import { OtpInput } from './OtpInput';
import { clientAuth } from '@/lib/client/firebase';
import { COUNTRIES, authCode, authMessage, maskPhone, toE164 } from '@/lib/client/authErrors';
import { sfx } from '@/lib/client/sound';

function useRecaptcha() {
  const host = useRef<HTMLDivElement>(null);
  const v = useRef<RecaptchaVerifier | null>(null);
  const fresh = () => {
    try {
      v.current?.clear();
    } catch {}
    host.current!.innerHTML = '';
    const el = document.createElement('div');
    host.current!.appendChild(el);
    v.current = new RecaptchaVerifier(clientAuth(), el, { size: 'invisible' });
    return v.current;
  };
  return { host, fresh };
}

function ErrorLine({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      {msg}
    </p>
  );
}

/**
 * Re-authenticate the current user: Google again, then the SMS second factor. Required before sensitive actions
 * (changing phone, deleting the account) so a stolen, long-lived session can't perform them.
 */
export function ReauthDialog({ open, onClose, onDone, reason }: { open: boolean; onClose: () => void; onDone: () => void; reason: string }) {
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);
  const [vid, setVid] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rc = useRecaptcha();

  async function start() {
    const u = clientAuth().currentUser;
    if (!u) return;
    setBusy(true);
    setError(null);
    try {
      await reauthenticateWithPopup(u, new GoogleAuthProvider());
      onDone(); // only possible if the account has no second factor (should not happen on slid)
    } catch (e) {
      if (authCode(e) === 'auth/multi-factor-auth-required') {
        const r = getMultiFactorResolver(clientAuth(), e as Parameters<typeof getMultiFactorResolver>[1]);
        const hint = r.hints.find((h) => h.factorId === PhoneMultiFactorGenerator.FACTOR_ID) as PhoneMultiFactorInfo | undefined;
        if (!hint) return setError('No phone factor found on this account.');
        try {
          const id = await new PhoneAuthProvider(clientAuth()).verifyPhoneNumber({ multiFactorHint: hint, session: r.session }, rc.fresh());
          setResolver(r);
          setVid(id);
          sfx.notify();
        } catch (err) {
          setError(authMessage(err));
        }
      } else if (authCode(e) !== 'auth/popup-closed-by-user') setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify(c = code) {
    if (!resolver || !vid || c.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      await resolver.resolveSignIn(PhoneMultiFactorGenerator.assertion(PhoneAuthProvider.credential(vid, c)));
      await clientAuth().currentUser?.getIdToken(true);
      sfx.success();
      reset();
      onDone();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setResolver(null);
    setVid(null);
    setCode('');
    setError(null);
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Confirm it’s you"
    >
      <div ref={rc.host} />
      {!vid ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">{reason} Sign in with Google again, then enter the code we text to your phone.</p>
          <ErrorLine msg={error} />
          <Button variant="primary" className="w-full" onClick={start} loading={busy}>
            <ShieldCheck className="h-4 w-4" /> Continue with Google
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">Enter the 6-digit code sent to {(resolver?.hints[0] as PhoneMultiFactorInfo | undefined)?.phoneNumber ?? 'your phone'}.</p>
          <OtpInput value={code} onChange={setCode} onComplete={verify} disabled={busy} error={!!error} />
          <ErrorLine msg={error} />
          <Button variant="primary" className="w-full" onClick={() => verify()} loading={busy} disabled={code.length !== 6}>
            Verify
          </Button>
        </div>
      )}
    </Modal>
  );
}

/** Replace the enrolled SMS number: re-auth → verify new number → enroll it → remove the old one. */
export function ChangePhoneDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const [step, setStep] = useState<'reauth' | 'phone' | 'code'>('reauth');
  const [country, setCountry] = useState('US');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [vid, setVid] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rc = useRecaptcha();

  function close() {
    setStep('reauth');
    setPhone('');
    setVid(null);
    setCode('');
    setError(null);
    onClose();
  }

  async function send() {
    const u = clientAuth().currentUser;
    const e164 = toE164(COUNTRIES.find((c) => c.code === country)?.dial ?? '1', phone);
    if (!u) return;
    if (!e164) return setError('Enter a valid mobile number.');
    if (!consent) return setError('Please agree to receive verification codes by SMS.');
    setBusy(true);
    setError(null);
    try {
      const session = await multiFactor(u).getSession();
      const id = await new PhoneAuthProvider(clientAuth()).verifyPhoneNumber({ phoneNumber: e164, session }, rc.fresh());
      setVid(id);
      setSentTo(e164);
      setStep('code');
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify(c = code) {
    const u = clientAuth().currentUser;
    if (!u || !vid || c.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const old = multiFactor(u).enrolledFactors.filter((f) => f.factorId === PhoneMultiFactorGenerator.FACTOR_ID);
      await multiFactor(u).enroll(PhoneMultiFactorGenerator.assertion(PhoneAuthProvider.credential(vid, c)), 'Mobile');
      for (const f of old) await multiFactor(u).unenroll(f);
      await u.getIdToken(true).catch(() => {});
      sfx.success();
      onChanged();
      close();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ReauthDialog open={open && step === 'reauth'} onClose={close} onDone={() => setStep('phone')} reason="Changing your verification phone requires a fresh sign-in." />
      <Modal open={open && step !== 'reauth'} onClose={close} title="Change verification phone">
        <div ref={rc.host} />
        {step === 'phone' ? (
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm text-muted">
              <Smartphone className="h-4 w-4 text-lime" /> Enter your new mobile number.
            </p>
            <div className="flex gap-2">
              <Select value={country} onChange={(e) => setCountry(e.target.value)} className="w-[132px] shrink-0" aria-label="Country code">
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} +{c.dial}
                  </option>
                ))}
              </Select>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" placeholder="Mobile number" aria-label="Mobile number" className="flex-1" />
            </div>
            <label className="flex items-start gap-3 text-[12.5px] text-muted">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#b7f532]" />
              I agree to receive one-time verification codes from slid by SMS at this number. Message and data rates may apply. No marketing texts.
            </label>
            <ErrorLine msg={error} />
            <Button variant="primary" className="w-full" onClick={send} loading={busy} disabled={!phone || !consent}>
              Send code
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted">Enter the code sent to {maskPhone(sentTo)}.</p>
            <OtpInput value={code} onChange={setCode} onComplete={verify} disabled={busy} error={!!error} />
            <ErrorLine msg={error} />
            <Button variant="primary" className="w-full" onClick={() => verify()} loading={busy} disabled={code.length !== 6}>
              Confirm new number
            </Button>
            <button onClick={() => setStep('phone')} className="w-full text-center text-xs text-muted hover:text-white">
              Use a different number
            </button>
          </div>
        )}
      </Modal>
    </>
  );
}
