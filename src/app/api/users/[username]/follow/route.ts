import { z } from 'zod';
import { route, fail, rateLimit } from '@/lib/server/http';
import { resolveUser, setFollow } from '@/lib/server/social';

export const POST = route({ body: z.object({ follow: z.boolean() }) }, async ({ ctx, params, body }) => {
  await rateLimit(`follow:${ctx!.uid}`, 60, 3600);
  const uid = await resolveUser(params.username);
  if (!uid) throw fail(404, 'user_not_found', 'Player not found.');
  return setFollow(ctx!.uid, uid, body.follow);
});
