import { z } from 'zod';
import { route } from '@/lib/server/http';
import { toggleListingFavorite } from '@/lib/server/market';

export const POST = route({ body: z.object({ favorite: z.boolean() }) }, async ({ ctx, params, body }) => toggleListingFavorite(ctx!.uid, params.id, body.favorite));
