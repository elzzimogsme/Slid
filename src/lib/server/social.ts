import 'server-only';
import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb, adminStorage } from './admin';
import { fail, rateLimit } from './http';
import { getActiveQuests } from './catalog';
import { loadActor, notifyUser } from './effects';
import { serializeProfile, type PublicProfile } from './account';
import { serializeInv } from './progression';
import { moderateText } from '@/lib/moderation';
import { XP } from '@/lib/levels';
import { rarityRank, type Rarity } from '@/lib/rarity';

const db = () => adminDb();
export const pairKey = (a: string, b: string) => [a, b].sort().join('_');

export async function isBlockedEither(a: string, b: string) {
  const [x, y] = await db().getAll(db().collection('blocks').doc(`${a}_${b}`), db().collection('blocks').doc(`${b}_${a}`));
  return x.exists || y.exists;
}
export async function areFriends(a: string, b: string) {
  return (await db().collection('friends').doc(pairKey(a, b)).get()).exists;
}

export async function getProfiles(uids: string[]): Promise<Map<string, PublicProfile>> {
  const unique = [...new Set(uids)].filter(Boolean);
  const out = new Map<string, PublicProfile>();
  for (let i = 0; i < unique.length; i += 100) {
    const snaps = await db().getAll(...unique.slice(i, i + 100).map((u) => db().collection('profiles').doc(u)));
    for (const s of snaps) if (s.exists) out.set(s.id, serializeProfile(s.data()!));
  }
  return out;
}

export function mini(p?: PublicProfile | null) {
  if (!p) return null;
  return { uid: p.uid, username: p.username, slidId: p.slidId, avatar: p.avatar, online: p.online, level: p.level, nameColor: p.nameColor, frame: p.frame, title: p.title };
}
export type MiniProfile = NonNullable<ReturnType<typeof mini>>;

/** Resolve a username or SLID ID (e.g. SL-ABC234) to a uid. */
export async function resolveUser(query: string): Promise<string | null> {
  const q = query.trim().replace(/^@/, '');
  if (/^SL-[A-Z0-9]{6,8}$/i.test(q)) {
    const s = await db().collection('slidIds').doc(q.toUpperCase()).get();
    return s.exists ? (s.data()!.uid as string) : null;
  }
  if (!/^[A-Za-z0-9_]{3,18}$/.test(q)) return null;
  const s = await db().collection('usernames').doc(q.toLowerCase()).get();
  return s.exists ? (s.data()!.uid as string) : null;
}

export async function searchUsers(viewer: string, q: string) {
  const query = q.trim().replace(/^@/, '');
  if (query.length < 2) return [];
  const exact = await resolveUser(query);
  const lower = query.toLowerCase().replace(/[^a-z0-9_]/g, '');
  const prefix = lower
    ? await db().collection('profiles').where('usernameLower', '>=', lower).where('usernameLower', '<', lower + '\uf8ff').limit(10).get()
    : null;
  const uids = [...(exact ? [exact] : []), ...(prefix?.docs.map((d) => d.id) ?? [])].filter((u) => u !== viewer);
  const profiles = await getProfiles(uids);
  const blocked = await blockedSet(viewer);
  return [...new Set(uids)].filter((u) => !blocked.has(u)).map((u) => mini(profiles.get(u))).filter(Boolean).filter((p) => p!.username !== 'deleted_user');
}

export async function blockedSet(uid: string): Promise<Set<string>> {
  const [mine, theirs] = await Promise.all([
    db().collection('blocks').where('blocker', '==', uid).get(),
    db().collection('blocks').where('blocked', '==', uid).get(),
  ]);
  return new Set([...mine.docs.map((d) => d.data().blocked), ...theirs.docs.map((d) => d.data().blocker)]);
}

// ---------------------------------------------------------------------------------------------
// Friends
// ---------------------------------------------------------------------------------------------
async function makeFriends(tx: FirebaseFirestore.Transaction, a: string, b: string, quests: Awaited<ReturnType<typeof getActiveQuests>>) {
  const [actorA, actorB] = [await loadActor(tx, a, quests), await loadActor(tx, b, quests)];
  tx.set(db().collection('friends').doc(pairKey(a, b)), { users: [a, b].sort(), since: Timestamp.now() });
  for (const [me, other] of [[actorA, actorB], [actorB, actorA]] as const) {
    me.stat('friends');
    me.event('add_friend');
    me.addXp(XP.friendAdded);
    me.notify({ type: 'friend_accepted', title: 'New friend', body: `You and ${other.username} are now friends.`, link: `/u/${other.username}` });
  }
  return [actorA, actorB];
}

export async function sendFriendRequest(uid: string, target: string) {
  await rateLimit(`friendreq:${uid}`, 20, 3600, 'You have sent a lot of friend requests. Try again later.');
  const to = await resolveUser(target);
  if (!to) throw fail(404, 'user_not_found', 'No player with that username or SLID ID.');
  if (to === uid) throw fail(400, 'self', 'You cannot add yourself.');
  const quests = await getActiveQuests();
  return db().runTransaction(async (tx) => {
    const [b1, b2, fr, out, inc] = await tx.getAll(
      db().collection('blocks').doc(`${uid}_${to}`),
      db().collection('blocks').doc(`${to}_${uid}`),
      db().collection('friends').doc(pairKey(uid, to)),
      db().collection('friendRequests').doc(`${uid}_${to}`),
      db().collection('friendRequests').doc(`${to}_${uid}`),
    );
    if (b1.exists) throw fail(403, 'blocked', 'Unblock this player first.');
    if (b2.exists) throw fail(403, 'unavailable', 'You can’t send a request to this player.');
    if (fr.exists) throw fail(409, 'already_friends', 'You are already friends.');
    if (out.exists && out.data()!.status === 'pending') throw fail(409, 'already_requested', 'Request already sent.');
    if (out.exists && out.data()!.status === 'declined' && Date.now() - out.data()!.updatedAt.toMillis() < 864e5) {
      throw fail(429, 'recently_declined', 'This player declined recently. Try again tomorrow.');
    }
    const now = Timestamp.now();
    if (inc.exists && inc.data()!.status === 'pending') {
      // They already asked us: sending a request back accepts theirs.
      const actors = await makeFriends(tx, uid, to, quests);
      tx.update(inc.ref, { status: 'accepted', updatedAt: now });
      actors.forEach((a) => a.commit(tx));
      return { status: 'accepted' as const };
    }
    const sender = await loadActor(tx, uid, quests);
    const receiver = await loadActor(tx, to, quests);
    tx.set(out.ref, { from: uid, to, status: 'pending', createdAt: now, updatedAt: now });
    receiver.notify({ type: 'friend_request', title: 'Friend request', body: `${sender.username} wants to be friends.`, link: '/friends?tab=requests', collapseKey: `fr_${uid}` });
    receiver.commit(tx);
    return { status: 'pending' as const };
  }).then((r) => ({ status: r.status }));
}

export async function respondFriendRequest(uid: string, fromUid: string, accept: boolean) {
  const quests = await getActiveQuests();
  return db().runTransaction(async (tx) => {
    const ref = db().collection('friendRequests').doc(`${fromUid}_${uid}`);
    const s = await tx.get(ref);
    if (!s.exists || s.data()!.status !== 'pending') throw fail(404, 'request_not_found', 'That request is no longer pending.');
    const now = Timestamp.now();
    if (!accept) {
      tx.update(ref, { status: 'declined', updatedAt: now });
      return { status: 'declined' };
    }
    const blocked = await tx.getAll(db().collection('blocks').doc(`${uid}_${fromUid}`), db().collection('blocks').doc(`${fromUid}_${uid}`));
    if (blocked.some((b) => b.exists)) throw fail(403, 'unavailable', 'You can’t add this player.');
    const actors = await makeFriends(tx, uid, fromUid, quests);
    tx.update(ref, { status: 'accepted', updatedAt: now });
    actors.forEach((a) => a.commit(tx));
    return { status: 'accepted' };
  });
}

export async function cancelFriendRequest(uid: string, toUid: string) {
  const ref = db().collection('friendRequests').doc(`${uid}_${toUid}`);
  const s = await ref.get();
  if (!s.exists || s.data()!.status !== 'pending') throw fail(404, 'request_not_found', 'That request is no longer pending.');
  await ref.update({ status: 'cancelled', updatedAt: Timestamp.now() });
  return { status: 'cancelled' };
}

export async function removeFriend(uid: string, other: string) {
  await db().runTransaction(async (tx) => {
    const ref = db().collection('friends').doc(pairKey(uid, other));
    const s = await tx.get(ref);
    if (!s.exists) throw fail(404, 'not_friends', 'You are not friends.');
    tx.delete(ref);
    tx.set(db().collection('profiles').doc(uid), { stats: { friends: FieldValue.increment(-1) } }, { merge: true });
    tx.set(db().collection('profiles').doc(other), { stats: { friends: FieldValue.increment(-1) } }, { merge: true });
  });
  return { removed: true };
}

export async function friendUids(uid: string): Promise<string[]> {
  const s = await db().collection('friends').where('users', 'array-contains', uid).get();
  return s.docs.map((d) => (d.data().users as string[]).find((u) => u !== uid)!).filter(Boolean);
}

export async function listFriends(uid: string) {
  const [friends, incoming, outgoing] = await Promise.all([
    db().collection('friends').where('users', 'array-contains', uid).get(),
    db().collection('friendRequests').where('to', '==', uid).where('status', '==', 'pending').get(),
    db().collection('friendRequests').where('from', '==', uid).where('status', '==', 'pending').get(),
  ]);
  const friendIds = friends.docs.map((d) => (d.data().users as string[]).find((u) => u !== uid)!);
  const reqFrom = incoming.docs.map((d) => d.data().from as string);
  const reqTo = outgoing.docs.map((d) => d.data().to as string);
  // Suggestions: friends of friends, then recently active public players.
  const fof = new Map<string, number>();
  if (friendIds.length) {
    for (let i = 0; i < Math.min(friendIds.length, 30); i += 30) {
      const s = await db().collection('friends').where('users', 'array-contains-any', friendIds.slice(i, i + 30)).limit(200).get();
      for (const d of s.docs) for (const u of d.data().users as string[]) if (u !== uid && !friendIds.includes(u)) fof.set(u, (fof.get(u) ?? 0) + 1);
    }
  }
  const recent = await db().collection('profiles').orderBy('lastSeen', 'desc').limit(25).get();
  const blocked = await blockedSet(uid);
  const exclude = new Set([uid, ...friendIds, ...reqFrom, ...reqTo, ...blocked]);
  const suggestionIds = [...[...fof.entries()].sort((a, b) => b[1] - a[1]).map(([u]) => u), ...recent.docs.map((d) => d.id)]
    .filter((u, i, arr) => !exclude.has(u) && arr.indexOf(u) === i)
    .slice(0, 8);
  const profiles = await getProfiles([...friendIds, ...reqFrom, ...reqTo, ...suggestionIds]);
  const visible = (u: string) => {
    const p = profiles.get(u);
    return p && p.username !== 'deleted_user' ? mini(p) : null;
  };
  const friendsOut = friendIds
    .map((u) => ({ ...visible(u)!, since: friends.docs.find((d) => (d.data().users as string[]).includes(u))?.data().since.toMillis(), lastSeen: profiles.get(u)?.lastSeen ?? null }))
    .filter((f) => f.uid)
    .sort((a, b) => Number(b.online) - Number(a.online) || (b.lastSeen ?? 0) - (a.lastSeen ?? 0));
  return {
    friends: friendsOut,
    incoming: reqFrom.map((u) => ({ profile: visible(u), at: incoming.docs.find((d) => d.data().from === u)!.data().createdAt.toMillis() })).filter((x) => x.profile),
    outgoing: reqTo.map((u) => ({ profile: visible(u), at: outgoing.docs.find((d) => d.data().to === u)!.data().createdAt.toMillis() })).filter((x) => x.profile),
    suggestions: suggestionIds.map((u) => ({ profile: visible(u), mutual: fof.get(u) ?? 0 })).filter((x) => x.profile),
  };
}

export async function blockUser(uid: string, target: string) {
  if (uid === target) throw fail(400, 'self', 'You cannot block yourself.');
  await db().runTransaction(async (tx) => {
    const fr = db().collection('friends').doc(pairKey(uid, target));
    const [f, r1, r2] = await tx.getAll(fr, db().collection('friendRequests').doc(`${uid}_${target}`), db().collection('friendRequests').doc(`${target}_${uid}`));
    tx.set(db().collection('blocks').doc(`${uid}_${target}`), { blocker: uid, blocked: target, at: Timestamp.now() });
    if (f.exists) {
      tx.delete(fr);
      tx.set(db().collection('profiles').doc(uid), { stats: { friends: FieldValue.increment(-1) } }, { merge: true });
      tx.set(db().collection('profiles').doc(target), { stats: { friends: FieldValue.increment(-1) } }, { merge: true });
    }
    for (const r of [r1, r2]) if (r.exists && r.data()!.status === 'pending') tx.update(r.ref, { status: 'cancelled', updatedAt: Timestamp.now() });
  });
  return { blocked: true };
}

export async function unblockUser(uid: string, target: string) {
  await db().collection('blocks').doc(`${uid}_${target}`).delete();
  return { blocked: false };
}

export async function listBlocked(uid: string) {
  const s = await db().collection('blocks').where('blocker', '==', uid).get();
  const profiles = await getProfiles(s.docs.map((d) => d.data().blocked));
  return s.docs.map((d) => mini(profiles.get(d.data().blocked))).filter(Boolean);
}

// ---------------------------------------------------------------------------------------------
// Messaging (accepted friends only)
// ---------------------------------------------------------------------------------------------
const typingAt = new Map<string, number>();

export async function sendMessage(
  uid: string,
  toUid: string,
  input: { text: string; attachment?: { type: 'item' | 'listing' | 'trade'; id: string } | null },
) {
  await rateLimit(`msg:${uid}`, 20, 60, 'You are sending messages too quickly.');
  if (uid === toUid) throw fail(400, 'self', 'You cannot message yourself.');
  const m = input.text?.trim() ? moderateText(input.text, { max: 1000, allowNewlines: true }) : input.attachment ? { ok: true as const, text: '' } : moderateText('', { max: 1000 });
  if (!m.ok) throw fail(400, 'message_blocked', m.reason);
  const convId = pairKey(uid, toUid);
  let attachment: Record<string, unknown> | null = null;
  if (input.attachment) {
    const a = input.attachment;
    if (a.type === 'item') {
      const s = await db().collection('inventory').doc(a.id).get();
      if (!s.exists || s.data()!.uid !== uid) throw fail(403, 'not_owner', 'You can only share collectibles you own.');
      const x = s.data()!;
      attachment = { type: 'item', id: a.id, name: x.name, image: x.image, rarity: x.rarity };
    } else if (a.type === 'listing') {
      const s = await db().collection('marketListings').doc(a.id).get();
      if (!s.exists) throw fail(404, 'not_found', 'Listing not found.');
      const x = s.data()!;
      attachment = { type: 'listing', id: a.id, name: x.item.name, image: x.item.image, rarity: x.item.rarity, price: x.price };
    } else if (a.type === 'trade') {
      const s = await db().collection('tradeRequests').doc(a.id).get();
      if (!s.exists || !(s.data()!.participants as string[]).includes(uid) || !(s.data()!.participants as string[]).includes(toUid)) throw fail(404, 'not_found', 'Trade not found.');
      attachment = { type: 'trade', id: a.id, name: 'Trade offer', status: s.data()!.status };
    }
  }
  const out = await db().runTransaction(async (tx) => {
    const convRef = db().collection('conversations').doc(convId);
    const [f, b1, b2, conv, sp] = await tx.getAll(
      db().collection('friends').doc(convId),
      db().collection('blocks').doc(`${uid}_${toUid}`),
      db().collection('blocks').doc(`${toUid}_${uid}`),
      convRef,
      db().collection('profiles').doc(uid),
    );
    if (b1.exists || b2.exists) throw fail(403, 'blocked', 'You can’t message this player.');
    if (!f.exists) throw fail(403, 'not_friends', 'You can only message friends.');
    const now = Timestamp.now();
    const msgRef = convRef.collection('messages').doc();
    tx.set(msgRef, { from: uid, text: m.text, attachment, at: now, deleted: false });
    const preview = m.text ? m.text.slice(0, 80) : attachment ? `Shared ${attachment.type === 'item' ? 'a collectible' : attachment.type === 'listing' ? 'a listing' : 'a trade'}` : '';
    tx.set(
      convRef,
      {
        participants: [uid, toUid].sort(),
        lastMessage: { from: uid, text: preview, at: now },
        lastAt: now,
        unread: { [toUid]: FieldValue.increment(1), [uid]: 0 },
        lastRead: { [uid]: now },
        typing: { [uid]: null },
        ...(conv.exists ? {} : { createdAt: now }),
      },
      { merge: true },
    );
    const muted = conv.exists && conv.data()!.muted?.[toUid];
    if (!muted) {
      tx.set(db().collection('notifications').doc(`${toUid}_msg_${convId}`), {
        uid: toUid, type: 'message', title: `Message from ${sp.data()!.username}`, body: preview, link: `/messages?c=${convId}`, image: null, read: false, at: now,
      });
    }
    return { id: msgRef.id, conversationId: convId };
  });
  return out;
}

export async function markConversationRead(uid: string, convId: string) {
  const ref = db().collection('conversations').doc(convId);
  const s = await ref.get();
  if (!s.exists || !(s.data()!.participants as string[]).includes(uid)) throw fail(404, 'not_found', 'Conversation not found.');
  await ref.set({ unread: { [uid]: 0 }, lastRead: { [uid]: Timestamp.now() } }, { merge: true });
  await db().collection('notifications').doc(`${uid}_msg_${convId}`).set({ read: true }, { merge: true }).catch(() => {});
  return { ok: true };
}

export async function setTyping(uid: string, convId: string) {
  const k = `${uid}_${convId}`;
  if ((typingAt.get(k) ?? 0) > Date.now() - 2500) return { ok: true };
  typingAt.set(k, Date.now());
  const ref = db().collection('conversations').doc(convId);
  const s = await ref.get();
  if (!s.exists || !(s.data()!.participants as string[]).includes(uid)) throw fail(404, 'not_found', 'Conversation not found.');
  await ref.set({ typing: { [uid]: Timestamp.now() } }, { merge: true });
  return { ok: true };
}

export async function muteConversation(uid: string, convId: string, muted: boolean) {
  const ref = db().collection('conversations').doc(convId);
  const s = await ref.get();
  if (!s.exists || !(s.data()!.participants as string[]).includes(uid)) throw fail(404, 'not_found', 'Conversation not found.');
  await ref.set({ muted: { [uid]: muted } }, { merge: true });
  return { muted };
}

export async function deleteMessage(uid: string, convId: string, messageId: string) {
  const ref = db().collection('conversations').doc(convId).collection('messages').doc(messageId);
  const s = await ref.get();
  if (!s.exists || s.data()!.from !== uid) throw fail(403, 'forbidden', 'You can only delete your own messages.');
  await ref.update({ deleted: true, text: '', attachment: null, deletedAt: Timestamp.now() });
  return { deleted: true };
}

export async function listConversations(uid: string) {
  const s = await db().collection('conversations').where('participants', 'array-contains', uid).orderBy('lastAt', 'desc').limit(50).get();
  const others = s.docs.map((d) => (d.data().participants as string[]).find((u) => u !== uid)!);
  const profiles = await getProfiles(others);
  return s.docs.map((d, i) => ({
    id: d.id,
    other: mini(profiles.get(others[i])),
    lastMessage: d.data().lastMessage ? { ...d.data().lastMessage, at: d.data().lastMessage.at.toMillis() } : null,
    unread: d.data().unread?.[uid] ?? 0,
    muted: !!d.data().muted?.[uid],
  }));
}

// ---------------------------------------------------------------------------------------------
// Community feed
// ---------------------------------------------------------------------------------------------
async function verifiedUpload(uid: string, path: string): Promise<string> {
  if (!new RegExp(`^posts/${uid}/[A-Za-z0-9_-]{8,64}\\.(webp|jpg|jpeg|png)$`).test(path)) throw fail(400, 'bad_image', 'Invalid image upload.');
  const file = adminStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) throw fail(400, 'bad_image', 'Image upload not found. Please try again.');
  const [meta] = await file.getMetadata();
  if (!String(meta.contentType).startsWith('image/') || Number(meta.size) > 5 * 1024 * 1024) throw fail(400, 'bad_image', 'Images must be under 5 MB.');
  let token = (meta.metadata?.firebaseStorageDownloadTokens as string | undefined)?.split(',')[0];
  if (!token) {
    token = crypto.randomUUID();
    await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: token } });
  }
  const bucket = file.bucket.name;
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST ? `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}` : 'https://firebasestorage.googleapis.com';
  return `${host}/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

export async function createPost(
  uid: string,
  input: { text?: string; imagePath?: string | null; inventoryId?: string | null; visibility: 'public' | 'friends'; sharedPostId?: string | null },
) {
  await rateLimit(`post:${uid}`, 6, 600, 'You are posting too often. Take a short break.');
  let text = '';
  if (input.text?.trim()) {
    const m = moderateText(input.text, { max: 1000, allowNewlines: true });
    if (!m.ok) throw fail(400, 'post_blocked', m.reason);
    text = m.text;
  }
  let item: Record<string, unknown> | null = null;
  if (input.inventoryId) {
    const s = await db().collection('inventory').doc(input.inventoryId).get();
    if (!s.exists || s.data()!.uid !== uid) throw fail(403, 'not_owner', 'You can only post collectibles you own.');
    const x = serializeInv(s);
    item = { inventoryId: x.id, itemId: x.itemId, name: x.name, image: x.image, rarity: x.rarity, packName: x.packName };
  }
  const image = input.imagePath ? await verifiedUpload(uid, input.imagePath) : null;
  let shared: Record<string, unknown> | null = null;
  if (input.sharedPostId) {
    const s = await db().collection('posts').doc(input.sharedPostId).get();
    if (!s.exists || s.data()!.removed || s.data()!.visibility !== 'public') throw fail(404, 'not_found', 'Only public posts can be shared.');
    const x = s.data()!;
    shared = { postId: s.id, uid: x.uid, username: x.username, text: x.text?.slice(0, 280) ?? '', image: x.image ?? null, item: x.item ?? null };
  }
  if (!text && !item && !image && !shared) throw fail(400, 'empty_post', 'Write something or attach a collectible or image.');
  const quests = await getActiveQuests();
  return db().runTransaction(async (tx) => {
    const actor = await loadActor(tx, uid, quests);
    const ref = db().collection('posts').doc();
    const at = Timestamp.now();
    const doc = {
      uid, username: actor.username, avatar: actor.profile.avatar ?? null, text, image, item, shared, visibility: input.visibility,
      likes: 0, comments: 0, shares: 0, removed: false, at,
    };
    tx.set(ref, doc);
    if (shared) tx.update(db().collection('posts').doc(shared.postId as string), { shares: FieldValue.increment(1) });
    actor.stat('posts');
    actor.addXp(XP.postCreated);
    actor.commit(tx);
    return { id: ref.id, post: { id: ref.id, ...doc, removed: undefined, at: at.toMillis(), liked: false } };
  });
}

function serializePost(d: FirebaseFirestore.DocumentSnapshot, liked: boolean) {
  const x = d.data()!;
  return {
    id: d.id, uid: x.uid, username: x.username, avatar: x.avatar, text: x.text, image: x.image, item: x.item, shared: x.shared ?? null,
    visibility: x.visibility, likes: x.likes, comments: x.comments, shares: x.shares ?? 0, at: x.at.toMillis(), liked,
  };
}

export async function listFeed(viewer: string | null, tab: 'all' | 'friends' | 'following' | 'user', opts: { cursor?: number; username?: string }) {
  const posts = db().collection('posts');
  let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  const before = opts.cursor ? Timestamp.fromMillis(opts.cursor) : null;
  const page = (q: FirebaseFirestore.Query) => (before ? q.where('at', '<', before) : q).orderBy('at', 'desc').limit(20).get();
  const blocked = viewer ? await blockedSet(viewer) : new Set<string>();
  if (tab === 'all') {
    docs = (await page(posts.where('visibility', '==', 'public').where('removed', '==', false))).docs;
  } else if (tab === 'user' && opts.username) {
    const uid = await resolveUser(opts.username);
    if (!uid) return { posts: [], nextCursor: null };
    const friend = viewer ? viewer === uid || (await areFriends(viewer, uid)) : false;
    const q = friend ? posts.where('uid', '==', uid).where('removed', '==', false) : posts.where('uid', '==', uid).where('visibility', '==', 'public').where('removed', '==', false);
    docs = (await page(q)).docs;
  } else if (viewer) {
    const ids =
      tab === 'friends'
        ? [...(await friendUids(viewer)), viewer]
        : (await db().collection('follows').where('follower', '==', viewer).limit(30).get()).docs.map((d) => d.data().followee as string);
    const friends = new Set(tab === 'friends' ? ids : await friendUids(viewer));
    if (ids.length) {
      const chunks: string[][] = [];
      for (let i = 0; i < ids.length && i < 90; i += 30) chunks.push(ids.slice(i, i + 30));
      const results = await Promise.all(chunks.map((c) => page(posts.where('uid', 'in', c).where('removed', '==', false))));
      docs = results
        .flatMap((r) => r.docs)
        .filter((d) => d.data().visibility === 'public' || friends.has(d.data().uid) || d.data().uid === viewer)
        .sort((a, b) => b.data().at.toMillis() - a.data().at.toMillis())
        .slice(0, 20);
    }
  }
  docs = docs.filter((d) => !blocked.has(d.data().uid));
  const likeRefs = viewer ? docs.map((d) => db().collection('likes').doc(`${d.id}_${viewer}`)) : [];
  const likes = likeRefs.length ? await db().getAll(...likeRefs) : [];
  return {
    posts: docs.map((d, i) => serializePost(d, !!likes[i]?.exists)),
    nextCursor: docs.length === 20 ? docs[docs.length - 1].data().at.toMillis() : null,
  };
}

async function canSeePost(viewer: string, post: FirebaseFirestore.DocumentData) {
  if (post.removed) return false;
  if (post.visibility === 'public' || post.uid === viewer) return !(await isBlockedEither(viewer, post.uid));
  return areFriends(viewer, post.uid);
}

export async function toggleLike(uid: string, postId: string, like: boolean) {
  await rateLimit(`like:${uid}`, 60, 60);
  const postRef = db().collection('posts').doc(postId);
  const likeRef = db().collection('likes').doc(`${postId}_${uid}`);
  const post = await postRef.get();
  if (!post.exists || !(await canSeePost(uid, post.data()!))) throw fail(404, 'not_found', 'Post not found.');
  const changed = await db().runTransaction(async (tx) => {
    const l = await tx.get(likeRef);
    if (like === l.exists) return false;
    if (like) tx.set(likeRef, { postId, uid, at: Timestamp.now() });
    else tx.delete(likeRef);
    tx.update(postRef, { likes: FieldValue.increment(like ? 1 : -1) });
    return true;
  });
  if (changed && like && post.data()!.uid !== uid) {
    const me = await db().collection('profiles').doc(uid).get();
    await notifyUser(post.data()!.uid, { type: 'post_like', title: 'New like', body: `${me.data()!.username} liked your post.`, link: `/community?post=${postId}`, collapseKey: `like_${postId}` });
  }
  return { liked: like };
}

export async function addComment(uid: string, postId: string, text: string, parentId?: string | null) {
  await rateLimit(`comment:${uid}`, 15, 60, 'You are commenting too quickly.');
  const m = moderateText(text, { max: 500, allowNewlines: true });
  if (!m.ok) throw fail(400, 'comment_blocked', m.reason);
  const postRef = db().collection('posts').doc(postId);
  const post = await postRef.get();
  if (!post.exists || !(await canSeePost(uid, post.data()!))) throw fail(404, 'not_found', 'Post not found.');
  let parentUid: string | null = null;
  if (parentId) {
    const p = await db().collection('comments').doc(parentId).get();
    if (!p.exists || p.data()!.postId !== postId) throw fail(404, 'not_found', 'Comment not found.');
    parentUid = p.data()!.uid;
  }
  const me = (await db().collection('profiles').doc(uid).get()).data()!;
  const ref = db().collection('comments').doc();
  await db().runTransaction(async (tx) => {
    tx.set(ref, { postId, uid, username: me.username, avatar: me.avatar ?? null, text: m.text, parentId: parentId ?? null, removed: false, at: Timestamp.now() });
    tx.update(postRef, { comments: FieldValue.increment(1) });
  });
  const targets = new Set([post.data()!.uid, parentUid].filter((x): x is string => !!x && x !== uid));
  for (const t of targets) {
    await notifyUser(t, { type: 'comment', title: parentUid === t ? 'New reply' : 'New comment', body: `${me.username}: ${m.text.slice(0, 80)}`, link: `/community?post=${postId}` });
  }
  return { id: ref.id };
}

/** A single post for deep links (`/community?post=`), with the same visibility rules as the feed. */
export async function getPost(viewer: string | null, postId: string) {
  const d = await db().collection('posts').doc(postId).get();
  if (!d.exists || d.data()!.removed) throw fail(404, 'not_found', 'Post not found.');
  const visible = viewer ? await canSeePost(viewer, d.data()!) : d.data()!.visibility === 'public';
  if (!visible) throw fail(404, 'not_found', 'Post not found.');
  const liked = viewer ? (await db().collection('likes').doc(`${postId}_${viewer}`).get()).exists : false;
  return serializePost(d, liked);
}

export async function listComments(viewer: string | null, postId: string) {
  const post = await db().collection('posts').doc(postId).get();
  if (!post.exists || post.data()!.removed) throw fail(404, 'not_found', 'Post not found.');
  if (post.data()!.visibility !== 'public' && (!viewer || !(await canSeePost(viewer, post.data()!)))) throw fail(404, 'not_found', 'Post not found.');
  const s = await db().collection('comments').where('postId', '==', postId).orderBy('at', 'asc').limit(200).get();
  const blocked = viewer ? await blockedSet(viewer) : new Set<string>();
  return s.docs
    .filter((d) => !d.data().removed && !blocked.has(d.data().uid))
    .map((d) => ({ id: d.id, uid: d.data().uid, username: d.data().username, avatar: d.data().avatar, text: d.data().text, parentId: d.data().parentId, at: d.data().at.toMillis() }));
}

export async function deletePost(uid: string, postId: string, isAdmin = false) {
  const ref = db().collection('posts').doc(postId);
  const s = await ref.get();
  if (!s.exists || (s.data()!.uid !== uid && !isAdmin)) throw fail(403, 'forbidden', 'You can only delete your own posts.');
  await ref.update({ removed: true, removedAt: Timestamp.now(), removedBy: uid });
  return { removed: true };
}

export async function deleteComment(uid: string, commentId: string, isAdmin = false) {
  const ref = db().collection('comments').doc(commentId);
  const s = await ref.get();
  if (!s.exists || (s.data()!.uid !== uid && !isAdmin)) throw fail(403, 'forbidden', 'You can only delete your own comments.');
  await ref.update({ removed: true });
  await db().collection('posts').doc(s.data()!.postId).update({ comments: FieldValue.increment(-1) });
  return { removed: true };
}

export async function setFollow(uid: string, target: string, follow: boolean) {
  if (uid === target) throw fail(400, 'self', 'You cannot follow yourself.');
  if (follow && (await isBlockedEither(uid, target))) throw fail(403, 'unavailable', 'You can’t follow this player.');
  const ref = db().collection('follows').doc(`${uid}_${target}`);
  const changed = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (follow === s.exists) return false;
    if (follow) tx.set(ref, { follower: uid, followee: target, at: Timestamp.now() });
    else tx.delete(ref);
    tx.set(db().collection('profiles').doc(uid), { following: FieldValue.increment(follow ? 1 : -1) }, { merge: true });
    tx.set(db().collection('profiles').doc(target), { followers: FieldValue.increment(follow ? 1 : -1) }, { merge: true });
    return true;
  });
  if (changed && follow) {
    const me = await db().collection('profiles').doc(uid).get();
    await notifyUser(target, { type: 'follow', title: 'New follower', body: `${me.data()!.username} followed you.`, link: `/u/${me.data()!.username}`, collapseKey: `follow_${uid}` });
  }
  return { following: follow };
}

export async function friendActivity(uid: string) {
  const friends = await friendUids(uid);
  const ids = [uid, ...friends].slice(0, 30);
  const s = await db().collection('activity').where('uid', 'in', ids).orderBy('at', 'desc').limit(30).get();
  return s.docs
    .filter((d) => d.data().visibility !== 'private')
    .map((d) => ({ id: d.id, uid: d.data().uid, username: d.data().username, avatar: d.data().avatar, type: d.data().type, text: d.data().text, image: d.data().image ?? null, rarity: d.data().rarity ?? null, link: d.data().link ?? null, at: d.data().at.toMillis() }));
}

export async function publicActivity() {
  const s = await db().collection('activity').where('visibility', '==', 'public').orderBy('at', 'desc').limit(20).get();
  return s.docs.map((d) => ({ id: d.id, uid: d.data().uid, username: d.data().username, avatar: d.data().avatar, type: d.data().type, text: d.data().text, image: d.data().image ?? null, rarity: d.data().rarity ?? null, link: d.data().link ?? null, at: d.data().at.toMillis() }));
}

/** Full profile page payload, honouring the owner’s privacy settings. */
export async function profilePage(viewer: string | null, username: string) {
  const uid = await resolveUser(username);
  if (!uid) throw fail(404, 'user_not_found', 'Player not found.');
  const snap = await db().collection('profiles').doc(uid).get();
  if (!snap.exists || snap.data()!.username === 'deleted_user') throw fail(404, 'user_not_found', 'Player not found.');
  const self = viewer === uid;
  const profile = serializeProfile(snap.data()!, self);
  const blocked = viewer && !self ? await isBlockedEither(viewer, uid) : false;
  if (blocked) throw fail(404, 'user_not_found', 'Player not found.');
  const friend = viewer && !self ? await areFriends(viewer, uid) : false;
  const priv = snap.data()!.privacy ?? {};
  const canSee = (level: string | undefined) => self || !level || level === 'public' || (level === 'friends' && friend);
  const restricted = !canSee(priv.profile);
  let relationship: 'self' | 'friends' | 'outgoing' | 'incoming' | 'none' = self ? 'self' : friend ? 'friends' : 'none';
  let following = false;
  let iBlocked = false;
  if (viewer && !self && !friend) {
    const [o, i] = await db().getAll(db().collection('friendRequests').doc(`${viewer}_${uid}`), db().collection('friendRequests').doc(`${uid}_${viewer}`));
    if (o.exists && o.data()!.status === 'pending') relationship = 'outgoing';
    else if (i.exists && i.data()!.status === 'pending') relationship = 'incoming';
  }
  if (viewer && !self) {
    const [f, b] = await db().getAll(db().collection('follows').doc(`${viewer}_${uid}`), db().collection('blocks').doc(`${viewer}_${uid}`));
    following = f.exists;
    iBlocked = b.exists;
  }
  let showcase: ReturnType<typeof serializeInv>[] = [];
  if (!restricted && profile.showcase.length) {
    const docs = await db().getAll(...profile.showcase.map((id) => db().collection('inventory').doc(id)));
    showcase = docs.filter((d) => d.exists && d.data()!.uid === uid).map(serializeInv);
  }
  const canSeeInv = canSee(priv.inventory);
  const canSeeActivity = canSee(priv.activity ?? 'public');
  const [listings, reviews, invSnap, actSnap] = restricted
    ? [null, null, null, null]
    : await Promise.all([
        db().collection('marketListings').where('sellerUid', '==', uid).where('status', '==', 'active').orderBy('createdAt', 'desc').limit(12).get(),
        db().collection('reviews').where('sellerUid', '==', uid).orderBy('at', 'desc').limit(10).get(),
        canSeeInv ? db().collection('inventory').where('uid', '==', uid).limit(1000).get() : null,
        canSeeActivity ? db().collection('activity').where('uid', '==', uid).orderBy('at', 'desc').limit(12).get() : null,
      ]);
  // Their rarest collectibles: shown when the owner hasn't pinned a showcase yet.
  const top = invSnap
    ? invSnap.docs
        .map(serializeInv)
        .sort((a, b) => rarityRank(b.rarity as Rarity) - rarityRank(a.rarity as Rarity) || a.units - b.units)
        .slice(0, 10)
    : [];
  const activity = (actSnap?.docs ?? [])
    .filter((d) => self || d.data().visibility === 'public' || (d.data().visibility === 'friends' && friend))
    .map((d) => ({ id: d.id, type: d.data().type, text: d.data().text, image: d.data().image ?? null, rarity: d.data().rarity ?? null, link: d.data().link ?? null, at: d.data().at.toMillis() }));
  return {
    profile: restricted ? { ...profile, bio: '', stats: null, showcase: [], badges: profile.badges.slice(0, 1) } : profile,
    restricted,
    relationship,
    following,
    blockedByMe: iBlocked,
    canViewInventory: canSeeInv,
    top,
    activity,
    canViewWishlist: self || priv.wishlist !== 'private',
    showcase,
    listings: listings?.docs.map((d) => listingCard(d)) ?? [],
    reviews: reviews?.docs.map((d) => ({ id: d.id, rating: d.data().rating, text: d.data().text, buyer: d.data().buyerUsername, at: d.data().at.toMillis() })) ?? [],
  };
}

export function listingCard(d: FirebaseFirestore.DocumentSnapshot) {
  const x = d.data()!;
  return {
    id: d.id,
    item: x.item,
    price: x.price,
    status: x.status,
    seller: x.seller,
    sellerUid: x.sellerUid,
    favorites: x.favorites ?? 0,
    views: x.views ?? 0,
    tags: x.tags ?? [],
    createdAt: x.createdAt?.toMillis?.() ?? null,
    soldAt: x.soldAt?.toMillis?.() ?? null,
    soldPrice: (x.soldPrice as number | undefined) ?? (x.status === 'sold' ? x.price : null),
    soldVia: (x.soldVia as string | undefined) ?? null,
  };
}

export async function inventoryOf(viewer: string | null, username: string) {
  const uid = await resolveUser(username);
  if (!uid) throw fail(404, 'user_not_found', 'Player not found.');
  const p = await db().collection('profiles').doc(uid).get();
  const level = p.data()?.privacy?.inventory ?? 'public';
  const self = viewer === uid;
  if (!self) {
    if (viewer && (await isBlockedEither(viewer, uid))) throw fail(404, 'user_not_found', 'Player not found.');
    if (level === 'private' || (level === 'friends' && !(viewer && (await areFriends(viewer, uid))))) {
      throw fail(403, 'inventory_private', 'This inventory is private.');
    }
  }
  const s = await db().collection('inventory').where('uid', '==', uid).limit(2000).get();
  return { uid, items: s.docs.map(serializeInv).sort((a, b) => (b.acquiredAt ?? 0) - (a.acquiredAt ?? 0)) };
}

export { FieldPath };
