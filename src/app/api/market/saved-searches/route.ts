import { z } from 'zod';
import { route } from '@/lib/server/http';
import { deleteSavedSearch, saveSearch, savedSearches } from '@/lib/server/market';

export const GET = route({}, async ({ ctx }) => ({ searches: await savedSearches(ctx!.uid) }));
export const POST = route(
  { body: z.object({ name: z.string().max(40), query: z.record(z.string(), z.union([z.string().max(80), z.number()])) }) },
  async ({ ctx, body }) => saveSearch(ctx!.uid, body.name, body.query),
);
export const DELETE = route({ body: z.object({ id: z.string().max(64) }) }, async ({ ctx, body }) => deleteSavedSearch(ctx!.uid, body.id));
