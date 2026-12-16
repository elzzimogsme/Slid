import { route } from '@/lib/server/http';
import { getWishlist } from '@/lib/server/market';

export const GET = route({ auth: 'optional' }, async ({ ctx, params }) => ({ items: await getWishlist(ctx?.uid ?? null, params.username) }));
