import { route } from '@/lib/server/http';
import { searchListings, type MarketQuery } from '@/lib/server/market';

export const GET = route({ auth: 'optional' }, async ({ ctx, url }) => {
  const sp = url.searchParams;
  const num = (k: string) => (sp.get(k) && Number.isFinite(Number(sp.get(k))) ? Number(sp.get(k)) : undefined);
  const q: MarketQuery = {
    q: sp.get('q')?.slice(0, 80) || undefined,
    rarity: sp.get('rarity')?.split(',').filter(Boolean),
    category: sp.get('category') || undefined,
    packId: sp.get('pack') || undefined,
    seller: sp.get('seller') || undefined,
    edition: sp.get('edition') || undefined,
    minPrice: num('min'),
    maxPrice: num('max'),
    sort: (sp.get('sort') as MarketQuery['sort']) || 'newest',
    page: num('page'),
  };
  return searchListings(ctx?.uid ?? null, q);
});
