import 'server-only';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

/**
 * Server-only Firebase Admin initialisation. Credentials come from server environment
 * variables and are never sent to the browser.
 *  - FIREBASE_SERVICE_ACCOUNT_BASE64: base64 of the service-account JSON (recommended on Vercel), or
 *  - FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
 *  - With FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST set, only a project id is needed.
 */
let app: App | undefined;
let db: Firestore | undefined;

export class ConfigError extends Error {}

function init(): App {
  if (app) return app;
  if (getApps().length) return (app = getApps()[0]);
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const usingEmulators = !!process.env.FIRESTORE_EMULATOR_HOST && !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (usingEmulators) {
    if (process.env.VERCEL_ENV === 'production') throw new ConfigError('Emulator variables must not be set in production.');
    return (app = initializeApp({ projectId: projectId || 'demo-slid', storageBucket }));
  }
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (b64) {
    const sa = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    return (app = initializeApp({ credential: cert(sa), projectId: sa.project_id, storageBucket }));
  }
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) {
    throw new ConfigError(
      'Firebase Admin is not configured. Set FIREBASE_SERVICE_ACCOUNT_BASE64, or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY. See README → "Server environment variables".',
    );
  }
  return (app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId, storageBucket }));
}

export function adminDb(): Firestore {
  if (db) return db;
  // Cache on globalThis: in development, hot reloads re-evaluate this module while the Admin app (and its
  // already-configured Firestore instance) survive, and settings() may only be called once per instance.
  const g = globalThis as unknown as { __slidDb?: Firestore };
  if (g.__slidDb) return (db = g.__slidDb);
  db = getFirestore(init());
  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {
    /* already configured by an earlier module instance */
  }
  g.__slidDb = db;
  return db;
}
export const adminAuth = () => getAuth(init());
export const adminStorage = () => getStorage(init());

export function isConfigured(): boolean {
  try {
    init();
    return true;
  } catch {
    return false;
  }
}
