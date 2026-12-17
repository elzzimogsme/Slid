'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Bookmark, ChevronLeft, Copy, Gem, Layers, Package, Share2, ShoppingBag, Sparkles, Store, Tag, TrendingUp, Users } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage } from '@/components/items';
import { ListingTile } from '@/components/market/ListingTile';
import { Button, Card, Coins, EmptyState, ErrorBox, RarityBadge, Skeleton, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { formatOdds, ODDS_TOTAL } from '@/lib/catalog';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import type { ListingCard } from '@/lib/types';

interface Detail {
  item: {
    id: string; name: string; variant: string | null; rarity: Rarity; units: number; image: string; category: string; description: string; score: number;
    packId: string; packName: string; packArt: string | null; packCost: number | null; packTheme: string | null; inPack: boolean;
  };
  market: { listings: ListingCard[]; activeCount: number; lowest: number | null; lastSale: number | null; averageRecent: number | null; sales: { id: string; price: number; soldAt: number; seller: string }[] };
  copies: number;
  wanted: number;
  viewer: { wishlisted: boolean; owned: { id: string; acquiredAt: number | null; acquiredVia: string; lock: { type: string } | null }[] } | null;
}

const VIA: Record<string, string> = { pack: 'Pulled from a pack', market: 'Bought on the marketplace', trade: 'Received in a trade', legacy: 'Carried over' };

export default function ItemPage() {
  const { id } = useParams<{ id: string }>();
  const { status } = useAuth();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = status === 'ready';

  const load = useCallback(() => {
    setErr(null);
    api<Detail>(`/api/items/${encodeURIComponent(id)}`, { auth: ready })
      .then(setD)
      .catch((e) => setErr(errMsg(e)));
  }, [id, ready]);
  useEffect(() => {
    if (status !== 'loading') load();
  }, [load, status]);

  async function toggleWish() {
    if (!d?.viewer) return;
    setBusy(true);
    try {
      const next = !d.viewer.wishlisted;
      await api('/api/wishlist', { method: 'POST', body: { itemId: d.item.id, wanted: next } });
      setD({ ...d, wanted: d.wanted + (next ? 1 : -1), viewer: { ...d.viewer, wishlisted: next } });
      sfx.toggle(next);
      toast.success(next ? 'Added to your wishlist' : 'Removed from your wishlist', next ? 'You will be notified when someone lists it.' : undefined);
    } catch (e) {
      toast.error('Could not update wishlist', errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const url = window.location.href;
    const title = d ? `${d.item.name} on slid` : 'slid';
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied', 'Share this collectible with anyone.');
      }
    } catch {
      /* share sheet dismissed */
    }
  }

  if (err)
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6">
        <ErrorBox message={err} onRetry={load} />
      </div>
    );
  if (!d)
    return (
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-8 md:grid-cols-[1fr_1.1fr] md:px-6">
        <Skeleton className="aspect-square" />
        <div className="space-y-3">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-28" />
          <Skeleton className="h-40" />
        </div>
      </div>
    );

  const { item, market } = d;
  const m = RARITY_META[item.rarity];
  const owned = d.viewer?.owned ?? [];
  const listable = owned.find((o) => !o.lock);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">
      <Link href={`/packs/${item.packId}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-white">
        <ChevronLeft className="h-4 w-4" /> {item.packName}
      </Link>

      <section className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Artwork */}
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="rarity-frame relative overflow-hidden rounded-3xl border bg-ink-2/70" data-rarity={item.rarity} style={{ borderColor: `${m.color}55` }}>
          <div className="absolute inset-0" style={{ background: `radial-gradient(60% 55% at 50% 45%, ${m.color}40, transparent 72%)` }} />
          {item.rarity === 'ultra' && <div className="rarity-ultra-ring absolute inset-[22%] rounded-full opacity-30 blur-3xl" />}
          <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${m.color}, transparent)` }} />
          <div className="relative grid aspect-square place-items-center p-10">
            <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} className="h-full w-full">
              <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="h-full w-full" />
            </motion.div>
          </div>
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-muted">
            <span className="rounded-md bg-black/40 px-2 py-1 backdrop-blur">{item.category}</span>
            <span className="rounded-md bg-black/40 px-2 py-1 font-semibold tabular-nums backdrop-blur" style={{ color: m.color }}>
              {formatOdds(item.units)} drop chance
            </span>
          </div>
        </motion.div>

        {/* Facts + actions */}
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <RarityBadge rarity={item.rarity} />
            {item.variant && <span className="rounded-md bg-white/[0.07] px-2 py-0.5 text-[11px] font-semibold text-soft">{item.variant}</span>}
            {!item.inPack && <span className="rounded-md bg-warn/15 px-2 py-0.5 text-[11px] font-semibold text-warn">Retired · no longer in a pack</span>}
          </div>
          <h1 className="mt-3 text-3xl font-black tracking-tight md:text-5xl">{item.name}</h1>
          <p className="mt-3 max-w-xl text-soft">{item.description}</p>

          <dl className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { k: 'Drop chance', v: formatOdds(item.units), sub: `about 1 in ${Math.round(ODDS_TOTAL / item.units).toLocaleString()}`, icon: Sparkles },
              { k: 'Collection score', v: item.score.toLocaleString(), sub: 'gameplay stat', icon: Gem },
              { k: 'In circulation', v: d.copies.toLocaleString(), sub: d.copies === 1 ? 'copy' : 'copies', icon: Layers },
              { k: 'Wanted by', v: d.wanted.toLocaleString(), sub: d.wanted === 1 ? 'player' : 'players', icon: Users },
            ].map(({ k, v, sub, icon: I }) => (
              <div key={k} className="rounded-xl border border-line/70 bg-card/60 p-3">
                <dt className="flex items-center gap-1.5 text-[11px] text-muted">
                  <I className="h-3.5 w-3.5" /> {k}
                </dt>
                <dd className="mt-1 text-lg font-bold tabular-nums">{v}</dd>
                <dd className="text-[11px] text-muted">{sub}</dd>
              </div>
            ))}
          </dl>

          <Card className="mt-4 p-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-[11px] text-muted">Lowest listing</p>
                <p className="mt-1 font-bold">{market.lowest != null ? <Coins value={market.lowest} /> : <span className="text-muted">—</span>}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted">Last sale</p>
                <p className="mt-1 font-bold">{market.lastSale != null ? <Coins value={market.lastSale} /> : <span className="text-muted">—</span>}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted">Avg. of last {market.sales.length || 10}</p>
                <p className="mt-1 font-bold">{market.averageRecent != null ? <Coins value={market.averageRecent} /> : <span className="text-muted">—</span>}</p>
              </div>
            </div>
            <p className="mt-3 text-center text-[11px] text-muted">Player prices in Slid Coins. Coins have no cash value.</p>
          </Card>

          <div className="mt-4 flex flex-wrap gap-2">
            {market.lowest != null && (
              <Link href={`/market/listing/${market.listings[0].id}`}>
                <Button variant="primary">
                  <ShoppingBag className="h-4 w-4" /> Buy cheapest · <Coins value={market.lowest} className="!text-ink" iconClass="!h-3.5 !w-3.5" />
                </Button>
              </Link>
            )}
            {listable && (
              <Link href={`/market/sell?inv=${listable.id}`}>
                <Button variant={market.lowest != null ? 'secondary' : 'primary'}>
                  <Tag className="h-4 w-4" /> List yours
                </Button>
              </Link>
            )}
            {item.inPack && (
              <Link href={`/packs/${item.packId}`}>
                <Button variant="secondary">
                  <Package className="h-4 w-4" /> Open {item.packName}
                </Button>
              </Link>
            )}
            {d.viewer && (
              <Button variant={d.viewer.wishlisted ? 'blue' : 'outline'} onClick={toggleWish} loading={busy}>
                <Bookmark className={cn('h-4 w-4', d.viewer.wishlisted && 'fill-current')} /> {d.viewer.wishlisted ? 'On wishlist' : 'Wishlist'}
              </Button>
            )}
            <Button variant="ghost" onClick={share}>
              {typeof navigator !== 'undefined' && 'share' in navigator ? <Share2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Share
            </Button>
          </div>

          {d.viewer && (
            <Card className="mt-4 p-4">
              <p className="text-sm font-semibold">Your copies</p>
              {owned.length === 0 ? (
                <p className="mt-1 text-sm text-muted">You don’t own this collectible yet.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {owned.slice(0, 6).map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 rounded-lg bg-ink/50 px-3 py-2 text-sm">
                      <span className="text-soft">{VIA[o.acquiredVia] ?? o.acquiredVia}</span>
                      <span className="flex items-center gap-2 text-xs text-muted">
                        {o.lock && <span className="rounded bg-warn/15 px-1.5 py-0.5 font-semibold text-warn">{o.lock.type === 'listing' ? 'Listed' : 'In trade'}</span>}
                        {timeAgo(o.acquiredAt)}
                      </span>
                    </li>
                  ))}
                  {owned.length > 6 && <li className="text-xs text-muted">+{owned.length - 6} more in your inventory</li>}
                </ul>
              )}
            </Card>
          )}
        </div>
      </section>

      {/* Listings */}
      <section className="mt-12">
        <div className="flex items-end justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <Store className="h-5 w-5 text-lime" /> Listings {market.activeCount > 0 && <span className="text-base font-medium text-muted">({market.activeCount})</span>}
          </h2>
          <Link href={`/market/search?q=${encodeURIComponent(item.name)}`} className="text-sm text-muted hover:text-white">
            Search marketplace →
          </Link>
        </div>
        {market.listings.length ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {market.listings.map((l) => (
              <ListingTile key={l.id} listing={l} />
            ))}
          </div>
        ) : (
          <div className="mt-4">
            <EmptyState icon={<Store className="h-6 w-6" />} title="No one is selling this right now" body="Add it to your wishlist and you’ll get a notification when a copy is listed." />
          </div>
        )}
      </section>

      {/* Sales history */}
      <section className="mt-12">
        <h2 className="flex items-center gap-2 text-xl font-bold">
          <TrendingUp className="h-5 w-5 text-sky" /> Recent sales
        </h2>
        {market.sales.length ? (
          <Card className="mt-4 overflow-hidden">
            <div className="flex h-28 items-end gap-1.5 border-b border-line/60 px-4 pb-3 pt-4">
              {[...market.sales].reverse().map((s) => {
                const max = Math.max(...market.sales.map((x) => x.price));
                return <div key={s.id} className="flex-1 rounded-t-md bg-gradient-to-t from-sky/40 to-sky" style={{ height: `${Math.max(8, (s.price / max) * 100)}%` }} title={`${s.price.toLocaleString()} coins · ${timeAgo(s.soldAt)}`} />;
              })}
            </div>
            <ul className="divide-y divide-line/60">
              {market.sales.map((s) => (
                <li key={s.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-muted">
                    Sold by <Link href={`/u/${s.seller}`} className="text-soft hover:text-white">{s.seller}</Link>
                  </span>
                  <span className="flex items-center gap-4">
                    <span className="text-xs text-muted">{timeAgo(s.soldAt)}</span>
                    <Coins value={s.price} />
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <p className="mt-3 text-sm text-muted">No completed sales yet.</p>
        )}
      </section>
    </div>
  );
}
