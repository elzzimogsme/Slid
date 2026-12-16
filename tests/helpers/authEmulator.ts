/**
 * Drives the Firebase Auth emulator through the same steps a real user takes:
 * Google sign-in → SMS MFA enrollment (or MFA sign-in challenge) → ID token with the
 * `firebase.sign_in_second_factor == "phone"` claim. Codes come from the emulator's
 * verification-code endpoint instead of a phone.
 */
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-slid';
const KEY = 'fake-api-key';

async function post(path: string, body: unknown) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/${path}?key=${KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j)}`);
  return j;
}

async function latestCode(sessionInfo: string): Promise<string> {
  const r = await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/verificationCodes`);
  const j = await r.json();
  const hit = (j.verificationCodes as { sessionInfo: string; code: string }[]).reverse().find((c) => c.sessionInfo === sessionInfo);
  if (!hit) throw new Error('no verification code issued');
  return hit.code;
}

export async function googleSignIn(sub: string, email: string, name = 'Test Player') {
  const idToken = JSON.stringify({ sub, email, email_verified: true, name });
  return post('v1/accounts:signInWithIdp', {
    postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`,
    requestUri: 'http://localhost',
    returnSecureToken: true,
    returnIdpCredential: true,
  });
}

export async function enrollPhone(idToken: string, phone: string) {
  const start = await post('v2/accounts/mfaEnrollment:start', { idToken, phoneEnrollmentInfo: { phoneNumber: phone, recaptchaToken: 'emulator' } });
  const sessionInfo = start.phoneSessionInfo.sessionInfo;
  const code = await latestCode(sessionInfo);
  return post('v2/accounts/mfaEnrollment:finalize', { idToken, phoneVerificationInfo: { sessionInfo, code } });
}

export async function mfaSignIn(pending: { mfaPendingCredential: string; mfaInfo: { mfaEnrollmentId: string }[] }, wrongCode = false) {
  const start = await post('v2/accounts/mfaSignIn:start', {
    mfaPendingCredential: pending.mfaPendingCredential,
    mfaEnrollmentId: pending.mfaInfo[0].mfaEnrollmentId,
    phoneSignInInfo: { recaptchaToken: 'emulator' },
  });
  const sessionInfo = start.phoneResponseInfo.sessionInfo;
  const code = wrongCode ? '000000' : await latestCode(sessionInfo);
  return post('v2/accounts/mfaSignIn:finalize', { mfaPendingCredential: pending.mfaPendingCredential, phoneVerificationInfo: { sessionInfo, code } });
}

/** Full new-user path. Returns an ID token that carries the phone second-factor claim. */
export async function newVerifiedUser(tag: string, phone = '+15555550' + String(Math.floor(Math.random() * 900) + 100)) {
  const sub = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const first = await googleSignIn(sub, `${sub}@example.com`);
  const enrolled = await enrollPhone(first.idToken, phone);
  return { sub, uid: first.localId as string, idToken: enrolled.idToken as string, unverifiedIdToken: first.idToken as string, phone };
}

export function decode(idToken: string) {
  return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());
}
