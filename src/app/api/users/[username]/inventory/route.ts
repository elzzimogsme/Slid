import { route } from '@/lib/server/http';
import { inventoryOf } from '@/lib/server/social';

export const GET = route({ auth: 'optional' }, async ({ ctx, params }) => inventoryOf(ctx?.uid ?? null, params.username));
