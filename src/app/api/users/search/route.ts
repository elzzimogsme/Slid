import { route, rateLimit } from '@/lib/server/http';
import { searchUsers } from '@/lib/server/social';

export const GET = route({}, async ({ ctx, url }) => {
  await rateLimit(`usearch:${ctx!.uid}`, 60, 60);
  return { users: await searchUsers(ctx!.uid, url.searchParams.get('q') ?? '') };
});
