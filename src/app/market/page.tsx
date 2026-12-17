'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Clock, Flame, Heart, Plus, Search, Sparkles, Star, Store, Tag, TrendingUp } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { ListingTile } from '@/components/market/ListingTile';
import { P2PNotice } from '@/components/market/P2PNotice';
import { ItemImage } from '@/components/items';
import { Avatar, Button, EmptyState, ErrorBox, Input, PageHeader, SectionTitle, Skeleton } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import type { ListingCard } from '@/lib/types';

interface Home {
  totals: { active: number; sellers: number };
  categories: { name: string; count: number }[];
  featured: ListingCard[];
  recent: ListingCard[];
  trending: ListingCard[];
  recommended: ListingCard[];
  recentlySold: ListingCard[];
  mostWanted: { itemId: string; name: string; image: string; rarity: Rarity; wanted: number; listings: number }[];
  popularSellers: { uid: string; username: string; avatar: string | null; level: number; sales: number; rating: number | null; badge: string }[];
  p2pTransfers: boolean;
}

function Row({ title, icon, list, href }: { title: string; icon: React.ReactNode; list: ListingCard[]; href?: string }) {
  if (!list.length) return null;
  return (
    <section className="mt-10">
      <SectionTitle icon={icon} title={title} action={href && <Link href={href} className="text-sm text-muted hover:text-white">See all →</Link>} />
      <div className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 lg:grid-cols-6">
        {list.slice(0, 6).map((l) => (
          <div key={l.id} className="w-[160px] shrink-0 md:w-auto">
            <ListingTile listing={l} />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function MarketPage() {
  const { status } = useAuth();
  const router = useRouter();
  const [d, setD] = useState<Home | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    if (status === 'loading') return;
    api<Home>('/api/market', { auth: status === 'ready' })
      .then(setD)
      .catch((e) => setError(errMsg(e)));
  }, [status]);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6">
      <PageHeader
        title="Marketplace"
        sub="Buy and sell collectibles with Slid Coins. Coins have no cash value — real-money deals are not allowed."
        icon={<Store className="h-5 w-5" />}
        actions={
          status === 'ready' && (
            <>
              <Link href="/market/mine">
                <Button variant="secondary" size="sm">
                  <Tag className="h-4 w-4" /> My listings
                </Button>
              </Link>
              <Link href="/market/sell">
                <Button variant="primary" size="sm">
                  <Plus className="h-4 w-4" /> Sell
                </Button>
              </Link>
            </>
          )
        }
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/market/search?q=${encodeURIComponent(q)}`);
        }}
        className="flex gap-2"
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search collectibles, packs or sellers" icon={<Search className="h-4 w-4" />} aria-label="Search marketplace" />
        <Button type="submit" variant="primary">
          Search
        </Button>
      </form>
      {d && (
        <div className="mt-4">
          <P2PNotice enabled={d.p2pTransfers} />
        </div>
      )}
      {error && (
        <div className="mt-6">
          <ErrorBox message={error} />
        </div>
      )}
      {!d && !error && (
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[3/4]" />
          ))}
        </div>
      )}
      {d && (
        <>
          <div className="no-scrollbar mt-6 flex gap-2 overflow-x-auto">
            {d.categories.map((c) => (
              <Link key={c.name} href={`/market/search?category=${c.name}`} className="flex shrink-0 items-center gap-2 rounded-xl border border-line bg-card/50 px-3.5 py-2 text-sm hover:border-lime/40">
                {c.name}
                <span className="text-xs text-muted">{c.count}</span>
              </Link>
            ))}
          </div>
          {d.totals.active === 0 ? (
            <div className="mt-10">
              <EmptyState icon={<Store className="h-6 w-6" />} title="No listings yet" body="The marketplace fills up as collectors list their pulls. Be the first seller!" action={status === 'ready' && <Link href="/market/sell"><Button variant="primary">List a collectible</Button></Link>} />
            </div>
          ) : (
            <>
              <p className="mt-4 text-xs text-muted">
                {d.totals.active.toLocaleString()} active listings from {d.totals.sellers.toLocaleString()} sellers
              </p>
              <Row title="Recommended for you" icon={<Heart className="h-5 w-5" />} list={d.recommended} />
              <Row title="Featured" icon={<Star className="h-5 w-5" />} list={d.featured} href="/market/search?sort=popular" />
              <Row title="Trending" icon={<TrendingUp className="h-5 w-5" />} list={d.trending} href="/market/search?sort=popular" />
              <Row title="Recently listed" icon={<Clock className="h-5 w-5" />} list={d.recent} href="/market/search?sort=newest" />
            </>
          )}
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            {d.mostWanted.length > 0 && (
              <section className="rounded-2xl border border-line/70 bg-card/40 p-5">
                <SectionTitle icon={<Flame className="h-5 w-5" />} title="Most wanted" sub="Items collectors have on their wishlists." />
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {d.mostWanted.slice(0, 6).map((w) => (
                    <Link key={w.itemId} href={`/market/search?q=${encodeURIComponent(w.name)}`} className="rounded-xl border border-line/70 bg-ink/50 p-2.5 hover:border-lime/40">
                      <ItemImage src={w.image} alt={w.name} rarity={w.rarity} className="mx-auto h-16 w-16" />
                      <p className="mt-1 truncate text-xs font-medium">{w.name}</p>
                      <p className="text-[10px]" style={{ color: RARITY_META[w.rarity].color }}>
                        {w.wanted} want · {w.listings} listed
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            {d.popularSellers.length > 0 && (
              <section className="rounded-2xl border border-line/70 bg-card/40 p-5">
                <SectionTitle icon={<Sparkles className="h-5 w-5" />} title="Top sellers" />
                <div className="mt-4 space-y-2">
                  {d.popularSellers.slice(0, 6).map((s) => (
                    <Link key={s.uid} href={`/u/${s.username}`} className="flex items-center gap-3 rounded-xl bg-ink/50 px-3 py-2.5 hover:bg-ink">
                      <Avatar src={s.avatar} name={s.username} size={34} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{s.username}</p>
                        <p className="text-xs text-muted">
                          {s.badge} · {s.sales} sales{s.rating !== null && ` · ★ ${s.rating.toFixed(1)}`}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
          <Row title="Recently sold" icon={<Tag className="h-5 w-5" />} list={d.recentlySold} />
        </>
      )}
    </div>
  );
}
