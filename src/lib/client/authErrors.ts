/** Human-readable messages for Firebase Auth error codes. Never claims a code was sent when the provider rejected the request. */
const MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': 'That code is incorrect. Check the SMS and try again.',
  'auth/code-expired': 'That code has expired. Request a new one.',
  'auth/session-expired': 'That code has expired. Request a new one.',
  'auth/invalid-verification-id': 'This verification attempt is no longer valid. Request a new code.',
  'auth/too-many-requests': 'Too many attempts from this device. Please wait a while before trying again.',
  'auth/quota-exceeded': 'We could not send an SMS right now (sending quota reached). Please try again later.',
  'auth/invalid-phone-number': 'That phone number is not valid. Include your country code.',
  'auth/missing-phone-number': 'Enter your phone number.',
  'auth/captcha-check-failed': 'The security check failed. Reload the page and try again.',
  'auth/invalid-app-credential': 'The security check failed. Reload the page and try again.',
  'auth/missing-app-credential': 'The security check failed. Reload the page and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for slid, or try again to use a full-page redirect.',
  'auth/unauthorized-domain': 'This website domain is not authorized for sign-in. The site owner must add it in Firebase Authentication → Settings → Authorized domains.',
  'auth/operation-not-allowed': 'Google sign-in or SMS multi-factor authentication is not enabled for this Firebase project. See the README setup guide.',
  'auth/admin-restricted-operation': 'This sign-in method is restricted for this project. See the README setup guide.',
  'auth/requires-recent-login': 'For your security, please sign in with Google again before continuing.',
  'auth/second-factor-already-in-use': 'This phone number is already enrolled on your account.',
  'auth/maximum-second-factor-count-exceeded': 'This account already has the maximum number of phone numbers enrolled.',
  'auth/unsupported-first-factor': 'Multi-factor authentication requires a supported sign-in method (Google).',
  'auth/unverified-email': 'Your Google account email must be verified before adding SMS verification.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-token-expired': 'Your session expired. Please sign in again.',
  'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method.',
  'auth/internal-error': 'Sign-in failed because of a configuration problem. Please try again later.',
  'auth/invalid-api-key': 'Firebase is misconfigured (invalid API key). See the README setup guide.',
  'auth/sms-region-not-allowed': 'SMS verification is not available for this phone number’s region.',
};

export function authCode(e: unknown): string {
  return (e as { code?: string })?.code ?? '';
}

export function authMessage(e: unknown): string {
  const code = authCode(e);
  if (MESSAGES[code]) return MESSAGES[code];
  if (code === 'auth/error-code:-39') return 'We could not send an SMS to this number right now. Please try again later.';
  const msg = (e as Error)?.message;
  return msg && !msg.startsWith('Firebase:') ? msg : 'Something went wrong with sign-in. Please try again.';
}

/** Mask a phone number for display, e.g. +1 ••• ••• 4242. */
export function maskPhone(p: string | null | undefined) {
  if (!p) return 'your phone';
  const digits = p.replace(/[^\d+]/g, '');
  const tail = digits.slice(-4);
  const cc = digits.startsWith('+') ? digits.slice(0, Math.max(2, digits.length - 10)) : '';
  return `${cc} ••• ••• ${tail}`.trim();
}

export const COUNTRIES: { code: string; dial: string; name: string }[] = [
  { code: 'US', dial: '1', name: 'United States' },
  { code: 'CA', dial: '1', name: 'Canada' },
  { code: 'GB', dial: '44', name: 'United Kingdom' },
  { code: 'IE', dial: '353', name: 'Ireland' },
  { code: 'AU', dial: '61', name: 'Australia' },
  { code: 'NZ', dial: '64', name: 'New Zealand' },
  { code: 'DE', dial: '49', name: 'Germany' },
  { code: 'FR', dial: '33', name: 'France' },
  { code: 'ES', dial: '34', name: 'Spain' },
  { code: 'IT', dial: '39', name: 'Italy' },
  { code: 'NL', dial: '31', name: 'Netherlands' },
  { code: 'BE', dial: '32', name: 'Belgium' },
  { code: 'SE', dial: '46', name: 'Sweden' },
  { code: 'NO', dial: '47', name: 'Norway' },
  { code: 'DK', dial: '45', name: 'Denmark' },
  { code: 'FI', dial: '358', name: 'Finland' },
  { code: 'PL', dial: '48', name: 'Poland' },
  { code: 'PT', dial: '351', name: 'Portugal' },
  { code: 'CH', dial: '41', name: 'Switzerland' },
  { code: 'AT', dial: '43', name: 'Austria' },
  { code: 'TR', dial: '90', name: 'Türkiye' },
  { code: 'AE', dial: '971', name: 'United Arab Emirates' },
  { code: 'SA', dial: '966', name: 'Saudi Arabia' },
  { code: 'QA', dial: '974', name: 'Qatar' },
  { code: 'KW', dial: '965', name: 'Kuwait' },
  { code: 'IN', dial: '91', name: 'India' },
  { code: 'PK', dial: '92', name: 'Pakistan' },
  { code: 'BD', dial: '880', name: 'Bangladesh' },
  { code: 'SG', dial: '65', name: 'Singapore' },
  { code: 'MY', dial: '60', name: 'Malaysia' },
  { code: 'PH', dial: '63', name: 'Philippines' },
  { code: 'ID', dial: '62', name: 'Indonesia' },
  { code: 'JP', dial: '81', name: 'Japan' },
  { code: 'KR', dial: '82', name: 'South Korea' },
  { code: 'BR', dial: '55', name: 'Brazil' },
  { code: 'MX', dial: '52', name: 'Mexico' },
  { code: 'AR', dial: '54', name: 'Argentina' },
  { code: 'ZA', dial: '27', name: 'South Africa' },
  { code: 'NG', dial: '234', name: 'Nigeria' },
  { code: 'EG', dial: '20', name: 'Egypt' },
];

export function toE164(dial: string, raw: string): string | null {
  const t = raw.trim();
  const digits = t.replace(/\D/g, '');
  if (t.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  const local = digits.replace(/^0+/, '');
  const full = dial + local;
  return local.length >= 6 && full.length <= 15 ? `+${full}` : null;
}
