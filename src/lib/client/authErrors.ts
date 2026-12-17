/** Human-readable messages for Firebase Auth error codes. Never claims a code was sent when the provider rejected the request. */
const MESSAGES: Record<string, string> = {
  'auth/too-many-requests': 'Too many attempts from this device. Please wait a while before trying again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for slid, or try again to use a full-page redirect.',
  'auth/unauthorized-domain': 'This website domain is not authorized for sign-in. The site owner must add it in Firebase Authentication → Settings → Authorized domains.',
  'auth/operation-not-allowed': 'Google sign-in is not enabled for this Firebase project. Enable it under Authentication → Sign-in method.',
  'auth/admin-restricted-operation': 'This sign-in method is restricted for this project. See the README setup guide.',
  'auth/requires-recent-login': 'For your security, please sign in with Google again before continuing.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-token-expired': 'Your session expired. Please sign in again.',
  'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method.',
  'auth/internal-error': 'Sign-in failed because of a configuration problem. Please try again later.',
  'auth/invalid-api-key': 'Firebase is misconfigured (invalid API key). See the README setup guide.',
};

export function authCode(e: unknown): string {
  return (e as { code?: string })?.code ?? '';
}

export function authMessage(e: unknown): string {
  const code = authCode(e);
  if (MESSAGES[code]) return MESSAGES[code];
  const msg = (e as Error)?.message;
  return msg && !msg.startsWith('Firebase:') ? msg : 'Something went wrong with sign-in. Please try again.';
}

