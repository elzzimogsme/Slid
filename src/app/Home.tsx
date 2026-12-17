'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Crown, Flame, Gem, Gift, Layers, Package, Radio, Scale, ShieldCheck, Sparkles, Store, Target, Trophy, Users, Zap } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { ItemImage, PackCard } from '@/components/items';
import { ListingTile } from '@/components/market/ListingTile';
import { LiveFeedPanel } from '@/components/shell/LiveOpens';
import { Avatar, Button, Coins, SectionTitle, Skeleton } from '@/components/ui';
import { api } from '@/lib/client/api';
import { formatOdds } from '@/lib/catalog';
import { RARITY_META, rarityRank } from '@/lib/rarity';
import type { ListingCard, Pack, PackItem } from '@/lib/types';

interface LbRow {
  rank: number;
  uid: string;
  username: string;
  avatar: string | null;
  value: number;
}

export function Home({ packs }: { packs: Pack[] }) {
  const { status } = useAuth();
  const [lb, setLb] = useState<LbRow[] | null>(null);
  const [market, setMarket] = useState<{ recent: ListingCard[]; recentlySold: ListingCard[] } | null>(null);
  useEffect(() => {
    api<{ rows: LbRow[] }>('/api/leaderboard?metric=score&period=weekly', { auth: false })
      .then((d) => setLb(d.rows.slice(0, 5)))
      .catch(() => setLb([]));
    api<{ recent: ListingCard[]; recentlySold: ListingCard[] }>('/api/market', { auth: false })
      .then((d) => setMarket({ recent: d.recent ?? [], recentlySold: d.recentlySold ?? [] }))
      .catch(() => setMarket({ recent: [], recentlySold: [] }));
  }, []);

  const featured = useMemo(() => [...packs].sort((a, b) => Number(b.tags.includes('featured')) - Number(a.tags.includes('featured')) || (b.opens ?? 0) - (a.opens ?? 0)), [packs]);
  const newest = [...packs].reverse().find((p) => p.tags.includes('new')) ?? packs[packs.length - 1];
  const fan = featured.slice(0, 3);
  const trending = useMemo(() => {
    const ranked = [...packs].filter((p) => (p.opens ?? 0) > 0).sort((a, b) => (b.opens ?? 0) - (a.opens ?? 0));
    return new Set(ranked.slice(0, Math.max(1, Math.ceil(ranked.length / 3))).map((p) => p.id));
  }, [packs]);
  const stats = useMemo(() => {
    const items = packs.reduce((s, p) => s + p.items.length, 0);
    const opens = packs.reduce((s, p) => s + (p.opens ?? 0), 0);
    const rarest = Math.min(...packs.flatMap((p) => p.items.map((i) => i.units)));
    return { items, opens, rarest: Number.isFinite(rarest) ? rarest : 0 };
  }, [packs]);
  // The two rarest collectibles from every pack: the chase pieces people open packs for.
  const chase = useMemo(
    () =>
      packs
        .flatMap((p) => [...p.items].sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || a.units - b.units).slice(0, 3).map((i) => ({ item: i, pack: p })))
        .sort((a, b) => rarityRank(b.item.rarity) - rarityRank(a.item.rarity) || a.item.units - b.item.units)
        .slice(0, 8),
    [packs],
  );

  return (
    <div className="mx-auto max-w-[1680px] px-4 md:px-6">
      {/* Hero */}
      <section className="relative mt-6 overflow-hidden rounded-3xl border border-line/70 bg-ink-2/70">
        <div className="absolute inset-0 bg-[radial-gradient(50%_70%_at_80%_40%,rgba(47,123,255,0.26),transparent_70%),radial-gradient(40%_60%_at_60%_85%,rgba(245,184,61,0.14),transparent_70%),radial-gradient(30%_50%_at_8%_10%,rgba(183,245,50,0.10),transparent_70%)]" />
        <div className="hero-grid absolute inset-0 opacity-40" />
        <div className="relative grid items-center gap-8 p-6 md:grid-cols-[1.05fr_1fr] md:p-12 xl:p-16">
          <div>
            {newest && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <Link href={`/packs/${newest.id}`} className="inline-flex items-center gap-2 rounded-full border border-lime/30 bg-lime/10 px-3 py-1 text-xs font-semibold text-lime transition-colors hover:bg-lime/15">
                  <Sparkles className="h-3.5 w-3.5" /> New: {newest.name} pack <ArrowRight className="h-3 w-3" />
                </Link>
              </motion.div>
            )}
            <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="mt-5 text-[42px] font-black leading-[1.02] tracking-tight md:text-6xl xl:text-7xl">
              Open packs.
              <br />
              Collect the <span className="bg-gradient-to-r from-lime to-[#e6ff9a] bg-clip-text text-transparent">rarest.</span>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-5 max-w-lg text-muted md:text-lg">
              Rip packs with exact published odds, build your collection, trade on the marketplace and climb the leaderboards. Every opening shows up in the live feed.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="mt-8 flex flex-wrap gap-3">
              <Link href="/packs">
                <Button variant="primary" size="lg">
                  <Zap className="h-4 w-4" /> Open a pack
                </Button>
              </Link>
              {status === 'ready' ? (
                <Link href="/rewards">
                  <Button variant="secondary" size="lg">
                    <Gift className="h-4 w-4" /> Daily reward
                  </Button>
                </Link>
              ) : (
                status !== 'loading' && (
                  <Link href="/auth">
                    <Button variant="secondary" size="lg">
                      Get 1,000 free coins
                    </Button>
                  </Link>
                )
              )}
            </motion.div>
            <p className="mt-4 text-xs text-muted">Slid Coins are free, virtual and have no cash value.</p>
          </div>
          <div className="relative flex h-[300px] items-end justify-center sm:h-[380px] xl:h-[440px]">
            {fan.map((p, i) => {
              const pos = fan.length === 3 ? [-1, 0, 1][i] : fan.length === 2 ? [-0.6, 0.6][i] : 0;
              const centre = pos === 0;
              return (
                <Link key={p.id} href={`/packs/${p.id}`} className="group absolute bottom-0 w-[44%] max-w-[280px]" style={{ left: `calc(50% + ${pos * 30}% - 22%)`, zIndex: centre ? 3 : 2 }}>
                  <motion.div
                    initial={{ opacity: 0, y: 40, rotate: pos * 10 }}
                    animate={{ opacity: 1, y: centre ? -16 : 0, rotate: pos * 7, scale: centre ? 1.06 : 0.92 }}
                    transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 110, damping: 16 }}
                    whileHover={{ rotate: 0, y: -28, scale: centre ? 1.1 : 0.98 }}
                    className="relative"
                  >
                    <div className="absolute inset-[15%] rounded-full blur-3xl transition-opacity group-hover:opacity-100" style={{ background: `${p.theme}66`, opacity: centre ? 0.9 : 0.5 }} />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.art} alt={`${p.name} pack`} className="relative w-full drop-shadow-[0_24px_40px_rgba(0,0,0,0.6)]" />
                    <div className="relative mt-2 text-center">
                      <p className="text-sm font-semibold">{p.name}</p>
                      <Coins value={p.cost} className="justify-center text-xs" />
                    </div>
                  </motion.div>
                </Link>
              );
            })}
          </div>
        </div>
        {/* Stats strip */}
        <div className="relative grid grid-cols-2 border-t border-line/60 bg-ink/40 md:grid-cols-4">
          {[
            { icon: Package, k: 'Packs', v: packs.length.toLocaleString() },
            { icon: Layers, k: 'Collectibles', v: stats.items.toLocaleString() },
            { icon: Flame, k: 'Packs opened', v: stats.opens.toLocaleString() },
            { icon: Gem, k: 'Rarest pull', v: stats.rarest ? formatOdds(stats.rarest) : '—' },
          ].map(({ icon: I, k, v }, i) => (
            <div key={k} className={`flex items-center gap-3 px-5 py-4 md:px-8 ${i % 2 ? 'border-l border-line/60' : ''} ${i >= 2 ? 'border-t border-line/60 md:border-t-0' : ''} ${i === 2 ? 'md:border-l' : ''}`}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-lime">
                <I className="h-4 w-4" />
              </span>
              <div>
                <p className="text-lg font-black tabular-nums leading-tight">{v}</p>
                <p className="text-[11px] uppercase tracking-wider text-muted">{k}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Packs */}
      <section className="mt-14">
        <SectionTitle
          icon={<Sparkles className="h-5 w-5" />}
          title="Featured packs"
          sub="Every pack shows the exact odds of every collectible before you open it."
          action={
            <Link href="/packs" className="text-sm text-muted hover:text-white">
              All packs →
            </Link>
          }
        />
        <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3">
          {featured.map((p, i) => (
            <PackCard key={p.id} pack={p} priority={i < 3} trending={trending.has(p.id)} size="lg" />
          ))}
        </div>
      </section>

      {/* Chase collectibles */}
      {chase.length > 0 && (
        <section className="mt-14">
          <SectionTitle icon={<Crown className="h-5 w-5" />} title="Chase collectibles" sub="The rarest pieces in every pack, with their real drop chance." />
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
            {chase.map(({ item, pack }, i) => (
              <ChaseCard key={`${pack.id}-${item.id}`} item={item} pack={pack} i={i} />
            ))}
          </div>
        </section>
      )}

      {/* Live + leaderboard */}
      <section className="mt-14 grid gap-6 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <SectionTitle icon={<Radio className="h-5 w-5" />} title="Live opens" sub="Every opening across slid, as it happens. Players can hide their name in privacy settings." />
          <div className="mt-5">
            <LiveFeedPanel limit={12} />
          </div>
        </div>
        <div className="rounded-2xl border border-line/70 bg-card/40 p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Trophy className="h-5 w-5 text-warn" /> Top collectors
            </h2>
            <Link href="/leaderboard" className="text-sm text-muted hover:text-white">
              This week →
            </Link>
          </div>
          <div className="mt-4 space-y-2">
            {lb === null && Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-12 rounded-xl" />)}
            {lb?.length === 0 && (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
                <Users className="mx-auto mb-2 h-6 w-6" />
                No scores yet this week. Open a pack to claim the top spot.
              </div>
            )}
            {lb?.map((r) => (
              <Link key={r.uid} href={`/u/${r.username}`} className="flex items-center gap-3 rounded-xl bg-ink/50 px-3 py-2.5 transition-colors hover:bg-ink">
                <span className="w-6 text-center text-sm font-bold text-muted">{r.rank === 1 ? <Crown className="mx-auto h-4 w-4 text-warn" /> : r.rank}</span>
                <Avatar src={r.avatar} name={r.username} size={30} />
                <span className="flex-1 truncate text-sm font-medium">{r.username}</span>
                <span className="flex items-center gap-1 text-sm font-semibold tabular-nums text-lime">
                  <Gem className="h-3.5 w-3.5" />
                  {r.value.toLocaleString()}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Marketplace */}
      <section className="mt-14">
        <SectionTitle
          icon={<Store className="h-5 w-5" />}
          title="Fresh on the marketplace"
          sub="Collectibles players just listed, priced in Slid Coins."
          action={
            <Link href="/market" className="text-sm text-muted hover:text-white">
              Marketplace →
            </Link>
          }
        />
        <div className="mt-5">
          {market === null ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="aspect-[4/5]" />
              ))}
            </div>
          ) : market.recent.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {market.recent.slice(0, 6).map((l) => (
                <ListingTile key={l.id} listing={l} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-dashed border-line bg-card/30 p-6 text-center sm:flex-row sm:text-left">
              <div>
                <p className="font-semibold">Nothing listed yet</p>
                <p className="text-sm text-muted">Pull something you love? List it and be the first seller on the board.</p>
              </div>
              <Link href="/market/sell">
                <Button variant="secondary">List a collectible</Button>
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="mt-14 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-2xl border border-line/70 bg-card/40 p-6">
          <h2 className="text-xl font-bold">How slid works</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              { icon: ShieldCheck, t: 'Sign in', d: 'Sign in with Google and start with 1,000 free Slid Coins.' },
              { icon: Sparkles, t: 'Open packs', d: 'Every pack lists the exact chance of every collectible. Try a free demo first.' },
              { icon: Target, t: 'Level up', d: 'Daily rewards, quests, achievements and leaderboards earn you more coins.' },
            ].map(({ icon: I, t, d }, i) => (
              <div key={t} className="rounded-xl border border-line/60 bg-ink/50 p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-lime/10 text-sm font-bold text-lime">{i + 1}</span>
                  <I className="h-4 w-4 text-muted" />
                </div>
                <p className="mt-3 font-semibold">{t}</p>
                <p className="mt-1 text-sm text-muted">{d}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-lime/20 bg-[radial-gradient(80%_100%_at_0%_0%,rgba(183,245,50,0.10),transparent_60%)] p-6">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <Scale className="h-5 w-5 text-lime" /> Fair by design
            </h2>
            <ul className="mt-4 space-y-2 text-sm text-soft">
              {['Server-side secure randomness for every roll', 'Exact odds published, always adding up to 100%', 'No pity timers, hidden weighting or near-miss tricks', 'Coins can’t be bought or cashed out'].map((t) => (
                <li key={t} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-lime" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <Link href="/legal/fairness" className="text-sm font-semibold text-lime hover:underline">
            How the odds work →
          </Link>
        </div>
      </section>
    </div>
  );
}

function ChaseCard({ item, pack, i }: { item: PackItem; pack: Pack; i: number }) {
  const m = RARITY_META[item.rarity];
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + Math.min(i * 0.04, 0.3) }}>
      <Link href={`/item/${item.id}`} className="rarity-frame group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-3 transition-transform hover:-translate-y-1" data-rarity={item.rarity} style={{ borderColor: `${m.color}55` }}>
        <div className="absolute inset-0 opacity-70 transition-opacity group-hover:opacity-100" style={{ background: `radial-gradient(70% 55% at 50% 35%, ${m.color}33, transparent 70%)` }} />
        <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: m.color }} />
        <div className="relative flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
          <span style={{ color: m.color }}>{m.label}</span>
          <span className="tabular-nums text-muted">{formatOdds(item.units)}</span>
        </div>
        <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="relative mx-auto my-2 aspect-square w-[86%] transition-transform duration-300 group-hover:scale-[1.06]" />
        <p className="relative truncate text-sm font-semibold">{item.name}</p>
        <p className="relative flex items-center gap-1.5 truncate text-[11px] text-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pack.art} alt="" className="h-4 w-4 object-contain" /> {pack.name}
        </p>
      </Link>
    </motion.div>
  );
}
