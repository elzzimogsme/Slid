import { route } from '@/lib/server/http';
import { marketHome } from '@/lib/server/market';
import { p2pEnabled } from '@/lib/server/http';

export const GET = route({ auth: 'optional' }, async ({ ctx }) => ({ ...(await marketHome(ctx?.uid ?? null)), p2pTransfers: p2pEnabled() }));
