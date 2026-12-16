import { z } from 'zod';
import { route, fail } from '@/lib/server/http';
import {
  blockUser, cancelFriendRequest, listBlocked, listFriends, removeFriend, resolveUser, respondFriendRequest, sendFriendRequest, unblockUser,
} from '@/lib/server/social';

export const GET = route({}, async ({ ctx, url }) => {
  if (url.searchParams.get('blocked')) return { blocked: await listBlocked(ctx!.uid) };
  return listFriends(ctx!.uid);
});

export const POST = route(
  { body: z.object({ action: z.enum(['request', 'accept', 'decline', 'cancel', 'remove', 'block', 'unblock']), target: z.string().min(1).max(64) }) },
  async ({ ctx, body }) => {
    const me = ctx!.uid;
    if (body.action === 'request') return sendFriendRequest(me, body.target);
    // Other actions accept a uid, username or SLID ID.
    const target = /^[A-Za-z0-9]{20,40}$/.test(body.target) ? body.target : await resolveUser(body.target);
    if (!target) throw fail(404, 'user_not_found', 'Player not found.');
    switch (body.action) {
      case 'accept': return respondFriendRequest(me, target, true);
      case 'decline': return respondFriendRequest(me, target, false);
      case 'cancel': return cancelFriendRequest(me, target);
      case 'remove': return removeFriend(me, target);
      case 'block': return blockUser(me, target);
      case 'unblock': return unblockUser(me, target);
    }
  },
);
