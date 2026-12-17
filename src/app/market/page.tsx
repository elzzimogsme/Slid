'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Activity, BarChart3, Clock, Crown, Flame, Gavel, Heart, Plus, Search, Sparkles, Star, Store, Tag, TrendingUp } from 'lucide-react';
import { Change } from '@/components/market/MarketBits';
import { useAuth } from '@/components/providers/AuthProvider';
import { ListingTile } from '@/components/market/ListingTile';
import { P2PNotice } from '@/components/market/P2PNotice';
import { ItemImage } from '@/components/items';
import { Avatar, Button, Coins, EmptyState, ErrorBox, Input, PageHeader, SectionTitle, Skeleton } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import type { ListingCard, PriceRow } from '@/lib/types';

interface Home {
  totals: { active: number; sellers: number; sales7d: number; volume7d: number };
  newToday: number;
  hotOffers: ListingCard[];
  movers: ListingCard[];
  highestValue: ListingCard[];
  mostTraded: (PriceRow & { name: string; image: string; rarity: Rarity; listing: ListingCard | null })[];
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
              <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ['Active listings', d.totals.active.toLocaleString()],
                  ['Sellers', d.totals.sellers.toLocaleString()],
                  ['Sales (7 days)', d.totals.sales7d.toLocaleString()],
                  ['Volume (7 days)', <Coins key="v" value={d.totals.volume7d} />],
                ].map(([k, v]) => (
                  <div key={k as string} className="rounded-xl border border-line/70 bg-card/40 px-4 py-3">
                    <dt className="text-[11px] uppercase tracking-wider text-muted">{k}</dt>
                    <dd className="mt-1 text-lg font-bold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
              <Row title="Recommended for you" icon={<Heart className="h-5 w-5" />} list={d.recommended} />
              <Row title="Featured" icon={<Star className="h-5 w-5" />} list={d.featured} href="/market/search?sort=popular" />
              <Row title="Trending" icon={<TrendingUp className="h-5 w-5" />} list={d.trending} href="/market/search?sort=popular" />
              <Row title={`Recently listed${d.newToday ? ` · ${d.newToday} new today` : ''}`} icon={<Clock className="h-5 w-5" />} list={d.recent} href="/market/search?sort=newest" />
              <Row title="Hot offers" icon={<Gavel className="h-5 w-5" />} list={d.hotOffers} />
              <Row title="Biggest price moves (7 days)" icon={<Activity className="h-5 w-5" />} list={d.movers} href="/market/search?sort=rising" />
              <Row title="Highest value" icon={<Crown className="h-5 w-5" />} list={d.highestValue} href="/market/search?sort=value" />
              {d.mostTraded.length > 0 && (
                <section className="mt-10">
                  <SectionTitle icon={<BarChart3 className="h-5 w-5" />} title="Most traded (7 days)" sub="Completed sales only. Estimates come from real sales, never from rarity." action={<Link href="/market/search?sort=volume" className="text-sm text-muted hover:text-white">See all →</Link>} />
                  <div className="mt-4 overflow-x-auto rounded-2xl border border-line/70">
                    <table className="w-full min-w-[560px] text-sm">
                      <thead className="bg-card/60 text-left text-[11px] uppercase tracking-wider text-muted">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Collectible</th>
                          <th className="px-4 py-2.5 text-right font-medium">Sales</th>
                          <th className="px-4 py-2.5 text-right font-medium">Volume</th>
                          <th className="px-4 py-2.5 text-right font-medium">Estimate</th>
                          <th className="px-4 py-2.5 text-right font-medium">7d</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.mostTraded.map((t) => (
                          <tr key={t.itemId} className="border-t border-line/60 hover:bg-white/[0.02]">
                            <td className="px-4 py-2">
                              <Link href={`/item/${t.itemId}`} className="flex items-center gap-2.5">
                                <ItemImage src={t.image} alt="" rarity={t.rarity} className="h-9 w-9" />
                                <span className="font-medium">{t.name}</span>
                              </Link>
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums">{t.sales7d}</td>
                            <td className="px-4 py-2 text-right"><Coins value={t.volume7d} /></td>
                            <td className="px-4 py-2 text-right">{t.estimate != null ? <Coins value={t.estimate} /> : <span className="text-xs text-muted">Not enough sales</span>}</td>
                            <td className="px-4 py-2 text-right"><Change pct={t.change7d} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            {d.mostWanted.length > 0 && (
              <section className="rounded-2xl border border-line/70 bg-card/40 p-5">
                <SectionTitle icon={<Flame className="h-5 w-5" />} title="Popular collectibles" sub="Most wishlisted by collectors." />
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
