import { route } from '@/lib/server/http';
import { collections } from '@/lib/server/progression';

export const GET = route({}, async ({ ctx }) => ({ collections: await collections(ctx!.uid) }));
