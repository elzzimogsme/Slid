import { platform } from './platform';
import { b64encode, utf8encode } from './bytes';

declare const process: { env: Record<string, string | undefined> };

export class ConfigError extends Error {}

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const env = (k: string) => process.env[k];

export const emulators = {
  firestore: () => env('FIRESTORE_EMULATOR_HOST'),
  auth: () => env('FIREBASE_AUTH_EMULATOR_HOST'),
  storage: () => env('FIREBASE_STORAGE_EMULATOR_HOST'),
};
export const usingEmulators = () => !!emulators.firestore() && !!emulators.auth();

export function projectId(): string {
  const id = env('FIREBASE_PROJECT_ID') || serviceAccount()?.project_id;
  if (!id) throw new ConfigError('FIREBASE_PROJECT_ID is not set in Script Properties.');
  return id;
}

let sa: ServiceAccount | null | undefined;
export function serviceAccount(): ServiceAccount | null {
  if (sa !== undefined) return sa;
  const raw = env('FIREBASE_SERVICE_ACCOUNT');
  if (!raw) return (sa = null);
  try {
    const j = JSON.parse(raw);
    if (!j.client_email || !j.private_key) throw new Error('missing fields');
    return (sa = j);
  } catch {
    throw new ConfigError('FIREBASE_SERVICE_ACCOUNT (Script Property) is not valid service-account JSON.');
  }
}

export function isConfigured(): boolean {
  if (usingEmulators()) return true;
  return !!serviceAccount() && !!env('FIREBASE_PROJECT_ID');
}

/** OAuth2 access token for the service account. Cached (CacheService) for ~50 minutes; never written to Sheets. */
export async function accessToken(): Promise<string> {
  const p = platform();
  const cached = p.cacheGet('slid:gtoken');
  if (cached) return cached;
  const acct = serviceAccount();
  if (!acct) throw new ConfigError('FIREBASE_SERVICE_ACCOUNT is not set. See gas/README.md.');
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown) => b64encode(utf8encode(JSON.stringify(o)), true);
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: acct.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = b64encode(p.signRs256(unsigned, acct.private_key), true);
  const res = await p.fetch({
    url: 'https://oauth2.googleapis.com/token',
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${unsigned}.${sig}`,
  });
  if (res.status !== 200) throw new ConfigError(`Google rejected the service account (${res.status}). Check FIREBASE_SERVICE_ACCOUNT.`);
  const j = JSON.parse(res.text) as { access_token: string; expires_in: number };
  p.cacheSet('slid:gtoken', j.access_token, Math.max(60, Math.min(j.expires_in - 600, 3000)));
  return j.access_token;
}

/** Authorization header for Google APIs (the emulators accept the literal "owner"). */
export async function authHeader(emulator: string | undefined): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${emulator ? 'owner' : await accessToken()}` };
}
