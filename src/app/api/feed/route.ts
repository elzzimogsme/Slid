import { z } from 'zod';
import { route } from '@/lib/server/http';
import { createPost, listFeed } from '@/lib/server/social';

export const GET = route({ auth: 'optional' }, async ({ ctx, url }) => {
  const tab = (url.searchParams.get('tab') ?? 'all') as 'all' | 'friends' | 'following' | 'user';
  const cursor = Number(url.searchParams.get('cursor')) || undefined;
  return listFeed(ctx?.uid ?? null, ['all', 'friends', 'following', 'user'].includes(tab) ? tab : 'all', { cursor, username: url.searchParams.get('username') ?? undefined });
});

export const POST = route(
  {
    body: z.object({
      text: z.string().max(1000).optional(),
      imagePath: z.string().max(200).nullable().optional(),
      inventoryId: z.string().max(64).nullable().optional(),
      sharedPostId: z.string().max(64).nullable().optional(),
      visibility: z.enum(['public', 'friends']).default('public'),
    }),
  },
  async ({ ctx, body }) => createPost(ctx!.uid, body),
);
