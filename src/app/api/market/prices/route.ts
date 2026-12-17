import { route } from '@/lib/server/http';
import { marketPrices } from '@/lib/server/market';

/** Market estimates per collectible, from completed sales only. `?ids=a,b` narrows the result. */
export const GET = route({ auth: 'none' }, async ({ url }) => {
  const ids = url.searchParams.get('ids')?.split(',').filter(Boolean).slice(0, 500);
  return { prices: await marketPrices(ids) };
});
