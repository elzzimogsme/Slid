/** Replaces src/lib/server/admin.ts in the Apps Script bundle (and in the emulator test run). */
import { Firestore, getFirestore } from './firestore';
import { AdminAuth } from './auth';
import { getStorage } from './storage';
import { ConfigError, isConfigured as configured, projectId } from './google-auth';

declare const process: { env: Record<string, string | undefined> };

export { ConfigError };
export const adminDb = (): Firestore => {
  projectId();
  return getFirestore();
};
const auth = new AdminAuth();
export const adminAuth = () => auth;
export const adminStorage = () => {
  const bucket = process.env.FIREBASE_STORAGE_BUCKET;
  if (!bucket) throw new ConfigError('FIREBASE_STORAGE_BUCKET is not set in Script Properties.');
  return getStorage(bucket);
};
export const isConfigured = () => configured();
