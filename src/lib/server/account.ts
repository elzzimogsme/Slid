import 'server-only';
import { randomBytes } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth, adminDb } from './admin';
import { fail, p2pEnabled } from './http';
import { getItemIndex } from './catalog';
import { START_COINS } from '@/lib/catalog';
import { cleanUsername, moderateText } from '@/lib/moderation';
import { EMPTY_STATS } from '@/lib/progression';
import { BANNERS, FRAMES, LEVEL_UNLOCKS, NAME_COLORS, levelForXp } from '@/lib/levels';

const db = () => adminDb();
const SLID_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newSlidId(): string {
  const bytes = randomBytes(6);
  return 'SL-' + Array.from(bytes, (b) => SLID_ID_ALPHABET[b % SLID_ID_ALPHABET.length]).join('');
}

export const DEFAULT_PRIVACY = {
  profile: 'public' as 'public' | 'friends' | 'private',
  activity: 'public' as 'public' | 'friends' | 'private',
  inventory: 'public' as 'public' | 'friends' | 'private',
  wishlist: 'public' as 'public' | 'private',
  liveOpens: true,
  showOnline: true,
};

export function validAvatar(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (/^gen:[A-Za-z0-9_-]{1,40}$/.test(v)) return v;
  if (/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 60_000) return v;
  return null;
}

export async function getMe(token: DecodedIdToken) {
  const [u, p] = await db().getAll(db().collection('users').doc(token.uid), db().collection('profiles').doc(token.uid));
  const flags = { p2pTransfers: p2pEnabled(), isAdmin: token.admin === true };
  if (!u.exists) return { needsProfile: true, user: null, profile: null, flags, suggestedName: suggestName(token) };
  const user = u.data()!;
  const profile = p.data()!;
  return {
    needsProfile: false,
    flags,
    user: {
      uid: token.uid,
      coins: user.coins,
      createdAt: user.createdAt?.toMillis?.() ?? null,
      daily: user.daily ?? null,
      marketRestricted: !!user.marketRestricted,
      maskedEmail: maskEmail(user.email),
    },
    profile: serializeProfile(profile, true),
  };
}

function suggestName(token: DecodedIdToken) {
  const base = String(token.name || token.email?.split('@')[0] || 'player').replace(/[^A-Za-z0-9_]/g, '').slice(0, 14);
  return base.length >= 3 ? base : 'player' + Math.floor(Math.random() * 9000 + 1000);
}

export function maskEmail(e?: string) {
  if (!e) return null;
  const [name, domain] = e.split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(1, name.length - 2))}@${domain}`;
}

/** Everything that is safe to show to other users. Never includes email, phone or coins. */
export function serializeProfile(p: FirebaseFirestore.DocumentData, self = false) {
  const online = p.privacy?.showOnline !== false && p.lastSeen && Date.now() - p.lastSeen.toMillis() < 3 * 60_000;
  return {
    uid: p.uid as string,
    username: p.username as string,
    slidId: p.slidId as string,
    avatar: (p.avatar as string) ?? null,
    bio: (p.bio as string) ?? '',
    banner: p.banner ?? 'banner-default',
    nameColor: p.nameColor ?? 'name-default',
    frame: p.frame ?? 'frame-none',
    title: p.title ?? null,
    createdAt: p.createdAt?.toMillis?.() ?? null,
    lastSeen: p.privacy?.showOnline === false && !self ? null : p.lastSeen?.toMillis?.() ?? null,
    online: !!online,
    level: p.level ?? 0,
    xp: p.xp ?? 0,
    stats: { ...EMPTY_STATS, ...(p.stats ?? {}) },
    badges: (p.badges as string[]) ?? [],
    titles: self ? ((p.titles as string[]) ?? []) : undefined,
    showcase: (p.showcase as string[]) ?? [],
    featuredAchievements: (p.featuredAchievements as string[]) ?? [],
    reputation: p.reputation ?? { reviewSum: 0, reviewCount: 0 },
    privacy: self ? { ...DEFAULT_PRIVACY, ...(p.privacy ?? {}) } : { profile: p.privacy?.profile ?? 'public', inventory: p.privacy?.inventory ?? 'public', wishlist: p.privacy?.wishlist ?? 'public' },
    followers: p.followers ?? 0,
    following: p.following ?? 0,
  };
}
export type PublicProfile = ReturnType<typeof serializeProfile>;

export async function createProfile(token: DecodedIdToken, input: { username: string; avatar?: string; smsConsent: boolean; termsAccepted: boolean }) {
  const username = cleanUsername(input.username);
  if (!username) throw fail(400, 'bad_username', 'Usernames are 3–18 letters, numbers or underscores.');
  if (!input.termsAccepted) throw fail(400, 'terms_required', 'Please accept the Terms of Service and Privacy Policy.');
  if (!input.smsConsent) throw fail(400, 'sms_consent_required', 'Please confirm SMS verification consent.');
  const avatar = validAvatar(input.avatar) ?? `gen:${token.uid.slice(0, 10)}`;
  const uid = token.uid;
  const googleSub: string | undefined = (token.firebase?.identities?.['google.com'] as string[] | undefined)?.[0];
  const items = await getItemIndex();

  return db().runTransaction(async (tx) => {
    const userRef = db().collection('users').doc(uid);
    const nameRef = db().collection('usernames').doc(username.toLowerCase());
    let slidId = newSlidId();
    const [userSnap, nameSnap, idSnap] = await tx.getAll(userRef, nameRef, db().collection('slidIds').doc(slidId));
    if (idSnap.exists) slidId = newSlidId() + randomBytes(1)[0] % 10;
    const legacyRef = googleSub ? db().collection('legacyUsers').doc(googleSub) : null;
    const legacy = legacyRef ? await tx.get(legacyRef) : null;
    if (userSnap.exists) throw fail(409, 'profile_exists', 'Your profile already exists.');
    if (nameSnap.exists) throw fail(409, 'username_taken', 'That username is taken.');

    const now = Timestamp.now();
    let coins = START_COINS;
    const ledger: { delta: number; reason: string }[] = [{ delta: START_COINS, reason: 'signup_bonus' }];
    const legacyData = legacy?.exists && !legacy.data()!.claimedBy ? legacy.data()! : null;
    if (legacyData) {
      // Carry over the balance from the original Sheets-based slid (replaces the signup bonus).
      coins = Math.max(0, Math.floor(Number(legacyData.coins) || 0));
      ledger[0] = { delta: coins, reason: 'legacy_migration' };
      tx.update(legacyRef!, { claimedBy: uid, claimedAt: now });
    }

    tx.set(nameRef, { uid, at: now });
    tx.set(db().collection('slidIds').doc(slidId), { uid });
    tx.set(userRef, {
      uid, username, email: token.email ?? null, googleSub: googleSub ?? null, coins, status: 'active', createdAt: now,
      achievements: {}, discovered: {}, milestones: {}, termsAcceptedAt: now, smsConsentAt: now,
    });
    const discovered: Record<string, Timestamp> = {};
    let stats = { ...EMPTY_STATS };
    if (legacyData?.inventory?.length) {
      for (const inv of legacyData.inventory as { itemId: string; at?: string }[]) {
        const it = items.get(inv.itemId);
        if (!it) continue;
        const ref = db().collection('inventory').doc();
        tx.set(ref, {
          uid, itemId: it.id, packId: it.packId, packName: it.packName, name: it.name, variant: it.variant ?? null, image: it.image,
          rarity: it.rarity, score: it.score, units: it.units, category: it.category, openingId: null,
          acquiredAt: now, acquiredVia: 'legacy', favorite: false, lock: null,
        });
        discovered[it.id] = now;
        stats = { ...stats, itemsCollected: stats.itemsCollected + 1, collectionScore: stats.collectionScore + it.score };
      }
      stats.uniqueItems = Object.keys(discovered).length;
      tx.set(userRef, { discovered }, { merge: true });
    }
    tx.set(db().collection('profiles').doc(uid), {
      uid, username, usernameLower: username.toLowerCase(), slidId, avatar, bio: '', banner: 'banner-default', nameColor: 'name-default',
      frame: 'frame-none', title: null, createdAt: now, lastSeen: now, privacy: DEFAULT_PRIVACY, stats, xp: 0, level: 0,
      badges: ['badge-beta'], titles: [], showcase: [], featuredAchievements: [], followers: 0, following: 0,
      reputation: { reviewSum: 0, reviewCount: 0 }, usernameChangedAt: now,
    });
    for (const l of ledger) tx.set(db().collection('coinLedger').doc(), { uid, ...l, balanceAfter: coins, at: now });
    tx.set(db().collection('notifications').doc(), {
      uid, type: 'welcome', title: 'Welcome to slid', body: `You received ${coins} free Slid Coins. Open your first pack!`, link: '/packs', read: false, at: now,
    });
    tx.set(db().collection('securityEvents').doc(), { uid, type: 'account_created', at: now });
    return { username, slidId, coins, migrated: !!legacyData };
  });
}

export async function isUsernameAvailable(name: string) {
  const username = cleanUsername(name);
  if (!username) return { available: false, reason: 'Usernames are 3–18 letters, numbers or underscores.' };
  const s = await db().collection('usernames').doc(username.toLowerCase()).get();
  return { available: !s.exists, reason: s.exists ? 'That username is taken.' : null };
}

export function unlockedCosmetics(level: number, badges: string[]) {
  const ids = new Set(['banner-default', 'name-default', 'frame-none']);
  for (const u of LEVEL_UNLOCKS) if (level >= u.level) ids.add(u.id);
  if (badges.includes('badge-legendary')) ids.add('banner-gilded');
  if (badges.includes('badge-mythic')) { ids.add('banner-ember'); ids.add('name-rose'); }
  return ids;
}

export async function updateProfile(uid: string, input: Record<string, unknown>) {
  const ref = db().collection('profiles').doc(uid);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const p = snap.data()!;
    const patch: Record<string, unknown> = {};
    const unlocked = unlockedCosmetics(levelForXp(p.xp ?? 0), p.badges ?? []);
    if (input.bio !== undefined) {
      if (input.bio === '') patch.bio = '';
      else {
        const m = moderateText(input.bio, { max: 200, allowNewlines: true });
        if (!m.ok) throw fail(400, 'bad_bio', m.reason);
        patch.bio = m.text;
      }
    }
    if (input.avatar !== undefined) {
      const a = validAvatar(input.avatar);
      if (!a) throw fail(400, 'bad_avatar', 'Avatars must be a PNG, JPEG or WebP under 45 KB.');
      patch.avatar = a;
    }
    for (const [key, table] of [['banner', BANNERS], ['nameColor', NAME_COLORS], ['frame', FRAMES]] as const) {
      const v = input[key];
      if (v === undefined) continue;
      if (typeof v !== 'string' || !(v in table)) throw fail(400, 'bad_cosmetic', 'Unknown cosmetic.');
      if (!unlocked.has(v)) throw fail(403, 'cosmetic_locked', 'Unlock this cosmetic by levelling up or earning achievements.');
      patch[key] = v;
    }
    if (input.title !== undefined) {
      if (input.title !== null && !(p.titles ?? []).includes(input.title)) throw fail(403, 'title_locked', 'You have not earned that title.');
      patch.title = input.title;
    }
    if (input.featuredAchievements !== undefined) {
      const ids = Array.isArray(input.featuredAchievements) ? input.featuredAchievements.slice(0, 3).map(String) : [];
      patch.featuredAchievements = ids;
    }
    if (input.privacy !== undefined && typeof input.privacy === 'object' && input.privacy) {
      const pr = input.privacy as Record<string, unknown>;
      const cur = { ...DEFAULT_PRIVACY, ...(p.privacy ?? {}) };
      const tri = (v: unknown) => (v === 'public' || v === 'friends' || v === 'private' ? v : undefined);
      patch.privacy = {
        profile: tri(pr.profile) ?? cur.profile,
        activity: tri(pr.activity) ?? cur.activity,
        inventory: tri(pr.inventory) ?? cur.inventory,
        wishlist: pr.wishlist === 'private' || pr.wishlist === 'public' ? pr.wishlist : cur.wishlist,
        liveOpens: typeof pr.liveOpens === 'boolean' ? pr.liveOpens : cur.liveOpens,
        showOnline: typeof pr.showOnline === 'boolean' ? pr.showOnline : cur.showOnline,
      };
    }
    if (input.username !== undefined) {
      const username = cleanUsername(input.username);
      if (!username) throw fail(400, 'bad_username', 'Usernames are 3–18 letters, numbers or underscores.');
      if (username !== p.username) {
        const last = p.usernameChangedAt?.toMillis?.() ?? 0;
        if (username.toLowerCase() !== p.usernameLower && Date.now() - last < 30 * 864e5) {
          throw fail(429, 'username_cooldown', 'You can change your username once every 30 days.');
        }
        const newRef = db().collection('usernames').doc(username.toLowerCase());
        if (username.toLowerCase() !== p.usernameLower) {
          const taken = await tx.get(newRef);
          if (taken.exists) throw fail(409, 'username_taken', 'That username is taken.');
          tx.delete(db().collection('usernames').doc(p.usernameLower));
          tx.set(newRef, { uid, at: Timestamp.now() });
        }
        patch.username = username;
        patch.usernameLower = username.toLowerCase();
        patch.usernameChangedAt = Timestamp.now();
        tx.update(db().collection('users').doc(uid), { username });
      }
    }
    if (input.showcase !== undefined) {
      const ids = Array.isArray(input.showcase) ? [...new Set(input.showcase.map(String))].slice(0, 5) : [];
      const refs = ids.map((id) => db().collection('inventory').doc(id));
      const docs = refs.length ? await tx.getAll(...refs) : [];
      if (docs.some((d) => !d.exists || d.data()!.uid !== uid)) throw fail(403, 'not_owner', 'You can only showcase collectibles you own.');
      patch.showcase = ids;
    }
    if (Object.keys(patch).length) tx.set(ref, patch, { merge: true });
    return { updated: Object.keys(patch) };
  });
}

/** Login activity keeps only a coarse network prefix, never the full IP address. */
function ipPrefixOf(ip: string): string | null {
  if (!ip) return null;
  if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':') + '::';
  const parts = ip.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.x.x` : null;
}

export async function recordSignIn(uid: string, ua: string, ip: string) {
  await db().collection('securityEvents').add({ uid, type: 'sign_in', ua: ua.slice(0, 200), ipPrefix: ipPrefixOf(ip), at: Timestamp.now() });
}

export function requestMeta(req: { headers: { get(name: string): string | null } }) {
  return { ua: req.headers.get('user-agent') ?? '', ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '' };
}

export async function listSecurityEvents(uid: string) {
  const s = await db().collection('securityEvents').where('uid', '==', uid).orderBy('at', 'desc').limit(20).get();
  return s.docs.map((d) => ({ id: d.id, type: d.data().type, ua: d.data().ua ?? null, ipPrefix: d.data().ipPrefix ?? null, at: d.data().at.toMillis() }));
}

export async function revokeSessions(uid: string, reason: 'user_request' | 'compromise_report' | 'admin') {
  await adminAuth().revokeRefreshTokens(uid);
  await db().collection('securityEvents').add({ uid, type: 'sessions_revoked', reason, at: Timestamp.now() });
}

export async function reportCompromise(uid: string, details: string) {
  await db().collection('reports').add({
    reporterUid: uid, targetType: 'account_security', targetId: uid, reason: 'account_compromise', details: details.slice(0, 1000),
    status: 'open', priority: 'high', at: Timestamp.now(),
  });
  await revokeSessions(uid, 'compromise_report');
}

const EXPORT_COLLECTIONS: [string, string][] = [
  ['inventory', 'uid'], ['openings', 'uid'], ['coinLedger', 'uid'], ['userQuests', 'uid'], ['userAchievements', 'uid'],
  ['notifications', 'uid'], ['posts', 'uid'], ['comments', 'uid'], ['marketListings', 'sellerUid'], ['wishlists', 'uid'],
  ['securityEvents', 'uid'], ['reports', 'reporterUid'],
];

export async function exportData(uid: string) {
  const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), note: 'Your slid data. Phone numbers are held by Firebase Authentication and are not stored by slid.' };
  const [u, p] = await db().getAll(db().collection('users').doc(uid), db().collection('profiles').doc(uid));
  out.user = u.data();
  out.profile = p.data();
  for (const [col, field] of EXPORT_COLLECTIONS) {
    const s = await db().collection(col).where(field, '==', uid).limit(5000).get();
    out[col] = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  return JSON.parse(JSON.stringify(out, (_k, v) => (v && typeof v === 'object' && '_seconds' in v ? new Date(v._seconds * 1000).toISOString() : v)));
}

/** Deletes the account: auth user removed, profile anonymised, listings/trades closed, username released. */
export async function deleteAccount(uid: string) {
  const d = db();
  const pSnap = await d.collection('profiles').doc(uid).get();
  const p = pSnap.data();
  const batchOps: Promise<unknown>[] = [];
  const listings = await d.collection('marketListings').where('sellerUid', '==', uid).where('status', 'in', ['active', 'paused']).get();
  for (const l of listings.docs) batchOps.push(l.ref.update({ status: 'removed', removedReason: 'account_deleted', updatedAt: Timestamp.now() }));
  const inv = await d.collection('inventory').where('uid', '==', uid).get();
  for (const i of inv.docs) batchOps.push(i.ref.update({ lock: null, ownerDeleted: true }));
  await Promise.all(batchOps);
  await d.runTransaction(async (tx) => {
    tx.set(d.collection('users').doc(uid), { status: 'deleted', email: null, googleSub: null, deletedAt: Timestamp.now(), coins: 0 }, { merge: true });
    tx.set(d.collection('profiles').doc(uid), { username: 'deleted_user', usernameLower: `deleted_${uid}`, avatar: null, bio: '', showcase: [], privacy: { ...DEFAULT_PRIVACY, profile: 'private', activity: 'private' } }, { merge: true });
    if (p?.usernameLower) tx.delete(d.collection('usernames').doc(p.usernameLower));
    if (p?.slidId) tx.delete(d.collection('slidIds').doc(p.slidId));
  });
  await d.collection('securityEvents').add({ uid, type: 'account_deleted', at: Timestamp.now() });
  await adminAuth().deleteUser(uid).catch(() => {});
  void FieldValue;
}
