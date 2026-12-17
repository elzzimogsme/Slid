import { route } from '@/lib/server/http';
import { itemDetail } from '@/lib/server/items';

export const GET = route({ auth: 'optional' }, async ({ ctx, params }) => itemDetail(ctx?.uid ?? null, params.id));
