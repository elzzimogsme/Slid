import { route } from '@/lib/server/http';
import { myListings } from '@/lib/server/market';

export const GET = route({}, async ({ ctx }) => myListings(ctx!.uid));
