/**
 * Lightweight server-side content filter. It blocks the most common scam / off-platform-cash
 * patterns and unknown links. Human moderation (reports queue) handles the rest.
 */
const CASH_PATTERNS: RegExp[] = [
  /\b(pay\s?pal|venmo|cash\s?app|cashapp|zelle|western\s?union|wire\s?transfer|apple\s?pay|google\s?pay|skrill|revolut)\b/i,
  /\b(bitcoin|btc|eth(ereum)?|usdt|tether|crypto|solana|wallet\s?address|seed\s?phrase)\b/i,
  /\b(gift\s?card\s?codes?|steam\s?codes?)\b/i,
  /\b(sell|buy|selling|buying)\b[^.]{0,40}(\$\s?\d|\d+\s?(usd|dollars?|bucks|\u20ac|eur|\u00a3|gbp))/i,
  /(\$\s?\d+|\d+\s?(usd|dollars?|bucks))[^.]{0,40}\b(for|per|each)\b/i,
  /\b(irl|real)\s?(money|cash)\b/i,
  /\b(gambl(e|ing)|casino|bet\s?site|stake\.com|roobet|csgoroll)\b/i,
];
const CONTACT_PATTERNS: RegExp[] = [
  /\b(discord\.gg|t\.me|telegram|whats\s?app|snap(chat)?\s?:)/i,
  /\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b/, // phone numbers
  /[\w.+-]+@[\w-]+\.[\w.]+/, // email addresses
];
const LINK = /\b((https?:\/\/|www\.)[^\s]+|[a-z0-9-]+\.(com|net|org|io|gg|xyz|ru|app|co|me|ly)\b[^\s]*)/i;
const PROFANITY = /\b(fuck|shit|bitch|cunt|nigg|fag)\w*/i;

export type ModerationResult = { ok: true; text: string } | { ok: false; reason: string };

export function moderateText(input: unknown, opts: { max: number; min?: number; allowNewlines?: boolean } = { max: 500 }): ModerationResult {
  if (typeof input !== 'string') return { ok: false, reason: 'Text is required.' };
  let text = input.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E]/g, '').trim();
  if (!opts.allowNewlines) text = text.replace(/\s+/g, ' ');
  text = text.replace(/\n{3,}/g, '\n\n');
  if (text.length < (opts.min ?? 1)) return { ok: false, reason: 'Text is too short.' };
  if (text.length > opts.max) return { ok: false, reason: `Keep it under ${opts.max} characters.` };
  if (CASH_PATTERNS.some((r) => r.test(text)))
    return { ok: false, reason: 'Real-money, crypto and gambling offers are not allowed on slid. Collectibles have no cash value.' };
  if (CONTACT_PATTERNS.some((r) => r.test(text)))
    return { ok: false, reason: 'For your safety, contact details and off-platform invites are not allowed.' };
  if (LINK.test(text)) return { ok: false, reason: 'Links are not allowed here.' };
  if (PROFANITY.test(text)) return { ok: false, reason: 'Please keep it friendly.' };
  return { ok: true, text };
}

export function cleanUsername(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.trim();
  if (!/^[A-Za-z0-9_]{3,18}$/.test(name)) return null;
  if (PROFANITY.test(name)) return null;
  if (/^(admin|slid|support|moderator|mod|staff|system|official)/i.test(name)) return null;
  return name;
}
