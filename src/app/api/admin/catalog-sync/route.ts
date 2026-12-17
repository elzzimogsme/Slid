import { z } from 'zod';
import { route } from '@/lib/server/http';
import { syncCatalogPacks } from '@/lib/server/migrations';

/** Admin: compare live packs with the packs defined in code; with apply=true, add missing packs and apply updates. */
export const POST = route({ auth: 'admin', body: z.object({ apply: z.boolean() }) }, async ({ ctx, body }) => syncCatalogPacks({ apply: body.apply, by: ctx!.uid }));
