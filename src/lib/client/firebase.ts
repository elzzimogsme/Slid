'use client';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, browserLocalPersistence, setPersistence, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

/** Public web config (safe to ship to browsers; access is enforced by Security Rules + the API). */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const USE_EMULATORS = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true';

const REQUIRED: [keyof typeof config, string][] = [
  ['apiKey', 'NEXT_PUBLIC_FIREBASE_API_KEY'],
  ['authDomain', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'],
  ['projectId', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID'],
  ['appId', 'NEXT_PUBLIC_FIREBASE_APP_ID'],
];

export function missingConfig(): string[] {
  return REQUIRED.filter(([k]) => !config[k]).map(([, env]) => env);
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

export function firebaseApp(): FirebaseApp {
  if (app) return app;
  const missing = missingConfig();
  if (missing.length) throw new Error(`Firebase is not configured: missing ${missing.join(', ')}`);
  app = getApps().length ? getApp() : initializeApp(config);
  return app;
}

export function clientAuth(): Auth {
  if (auth) return auth;
  auth = getAuth(firebaseApp());
  if (USE_EMULATORS) {
    connectAuthEmulator(auth, `http://${process.env.NEXT_PUBLIC_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
    // Local emulator only: the emulator never sends real SMS (codes appear in the emulator UI/logs), so the
    // reCAPTCHA check is skipped. This branch is never taken in production builds without the emulator flag.
    auth.settings.appVerificationDisabledForTesting = true;
  }
  void setPersistence(auth, browserLocalPersistence);
  return auth;
}

export function clientDb(): Firestore {
  if (db) return db;
  db = getFirestore(firebaseApp());
  if (USE_EMULATORS) {
    const [h, p] = (process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    connectFirestoreEmulator(db, h, Number(p));
  }
  return db;
}

export function clientStorage(): FirebaseStorage {
  if (storage) return storage;
  storage = getStorage(firebaseApp());
  if (USE_EMULATORS) {
    const [h, p] = (process.env.NEXT_PUBLIC_STORAGE_EMULATOR_HOST || '127.0.0.1:9199').split(':');
    connectStorageEmulator(storage, h, Number(p));
  }
  return storage;
}
