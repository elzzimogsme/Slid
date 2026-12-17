#!/usr/bin/env node
/**
 * Grants or removes the `admin` custom claim. Run it from a trusted machine with server credentials:
 *
 *   node scripts/set-admin.mjs <uid | email> [--remove]
 *
 * Credentials (same as the app server): FIREBASE_SERVICE_ACCOUNT_BASE64, or
 * FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY. With FIREBASE_AUTH_EMULATOR_HOST
 * set it targets the emulator instead. The user must sign in again for the claim to take effect.
 * There is deliberately no web endpoint that can grant admin rights.
 */
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const [target, flag] = process.argv.slice(2);
if (!target || (flag && flag !== '--remove')) {
  console.error('Usage: node scripts/set-admin.mjs <uid | email> [--remove]');
  process.exit(1);
}

function app() {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) return initializeApp({ projectId: projectId || 'demo-slid' });
  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    const sa = JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8'));
    return initializeApp({ credential: cert(sa), projectId: sa.project_id });
  }
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) {
    console.error('Missing Firebase Admin credentials. See README → "Server environment variables".');
    process.exit(1);
  }
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
}

const a = app();
const auth = getAuth(a);
const user = target.includes('@') ? await auth.getUserByEmail(target) : await auth.getUser(target);
const admin = flag !== '--remove';
const claims = { ...(user.customClaims ?? {}) };
if (admin) claims.admin = true;
else delete claims.admin;
await auth.setCustomUserClaims(user.uid, claims);
// Force a token refresh so the change applies on next request rather than after the token expires.
await auth.revokeRefreshTokens(user.uid);
await getFirestore(a)
  .collection('adminAuditLogs')
  .add({ adminUid: 'cli', action: admin ? 'admin.grant' : 'admin.revoke', target: user.uid, details: { via: 'scripts/set-admin.mjs' }, at: Timestamp.now() });
const mfa = user.multiFactor?.enrolledFactors?.length ?? 0;
console.log(`${admin ? 'Granted' : 'Removed'} admin for ${user.uid}.${mfa ? '' : ' Note: this user has no second factor enrolled yet, so they cannot use the API until they finish SMS setup.'}`);
console.log('They have been signed out and must sign in again.');
process.exit(0);
