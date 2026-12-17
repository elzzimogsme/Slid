/**
 * Drives the Firebase Auth emulator through the same step a real user takes: Google sign-in,
 * which yields an ID token with firebase.sign_in_provider == "google.com".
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

export async function googleSignIn(sub: string, email: string, name = 'Test Player') {
  const idToken = JSON.stringify({ sub, email, email_verified: true, name });
  return post('v1/accounts:signInWithIdp', {
    postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`,
    requestUri: 'http://localhost',
    returnSecureToken: true,
    returnIdpCredential: true,
  });
}

/** Full new-user path: a Google sign-in through the Auth emulator. Returns the ID token the browser would send. */
export async function newVerifiedUser(tag: string) {
  const sub = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const g = await googleSignIn(sub, `${sub}@example.com`);
  return { sub, uid: g.localId as string, idToken: g.idToken as string };
}

/** An email/password account (NOT Google) – the API must refuse it. */
export async function passwordUser() {
  const j = await post('v1/accounts:signUp', { email: `pw-${Date.now()}@example.com`, password: 'correct-horse-battery', returnSecureToken: true });
  return { uid: j.localId as string, idToken: j.idToken as string };
}

export function decode(idToken: string) {
  return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());
}
