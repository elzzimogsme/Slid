import 'server-only';
// Firebase access for the backend. The backend runs in Google Apps Script, so these are the REST adapters in
// gas/src (Firestore, Identity Toolkit token verification, Cloud Storage) rather than the Admin SDK.
export { adminDb, adminAuth, adminStorage, isConfigured, ConfigError } from '../../../gas/src/admin';
