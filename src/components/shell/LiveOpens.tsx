'use client';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { Radio } from 'lucide-react';
import { RARITY_META, rarityRank } from '@/lib/rarity';
import { ItemImage } from '@/components/items';
import { timeAgo } from '@/components/ui';
import { useLiveOpens } from './useLive';
import type { GlobalOpen } from '@/lib/types';

function Who({ o }: { o: GlobalOpen }) {
  return o.username ? (
    <Link href={`/u/${o.username}`} className="truncate font-medium text-soft hover:text-white">
      {o.username}
    </Link>
  ) : (
    <span className="truncate text-muted">Hidden player</span>
  );
}

/** Desktop vertical rail (PackDraw-style live drops). */
export function LiveRail() {
  const opens = useLiveOpens(24);
  return (
    <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-[104px] shrink-0 flex-col border-r border-line/60 bg-ink-2/40 xl:flex" aria-label="Live opens">
      <div className="flex items-center justify-center gap-1.5 border-b border-line/60 py-3 text-[11px] font-bold uppercase tracking-[0.14em] text-lime">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-lime" />
        </span>
        Live
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2 [mask-image:linear-gradient(to_bottom,black_85%,transparent)]">
        {opens === null &&
          Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton mb-2 aspect-[4/5] rounded-xl" />)}
        {opens?.length === 0 && <p className="px-1 pt-4 text-center text-[11px] text-muted">No opens yet. Be the first!</p>}
        <AnimatePresence initial={false}>
          {opens?.map((o) => {
            const m = RARITY_META[o.rarity] ?? RARITY_META.common;
            const big = rarityRank(o.rarity) >= rarityRank('legendary');
            return (
              <motion.div
                key={o.id}
                layout
                initial={{ opacity: 0, x: -24, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                className="group relative mb-2 overflow-hidden rounded-xl border bg-card/80 p-1.5"
                style={{ borderColor: `${m.color}${big ? '88' : '33'}`, boxShadow: big ? `0 0 18px -6px ${m.color}` : undefined }}
                title={`${o.username ?? 'Hidden player'} opened ${o.name} (${m.label}) from ${o.packName}`}
              >
                <div className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: `linear-gradient(to top, ${m.color}26, transparent)` }} />
                <Link href={`/packs/${o.packId}`} className="relative block">
                  <ItemImage src={o.image} alt={o.name} rarity={o.rarity} className="mx-auto aspect-square w-full p-1" />
                </Link>
                <p className="relative truncate text-[10px] font-semibold leading-tight" style={{ color: m.color }}>
                  {m.label}
                </p>
                <div className="relative flex text-[10px] leading-tight">
                  <Who o={o} />
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </aside>
  );
}

/** Horizontal ticker for small/medium screens. */
export function LiveTicker() {
  const opens = useLiveOpens(16);
  if (!opens?.length) return null;
  return (
    <div className="border-b border-line/50 bg-ink-2/50 xl:hidden" aria-label="Live opens">
      <div className="flex items-center gap-2 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
        <span className="flex shrink-0 items-center gap-1 rounded-md bg-lime/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-lime">
          <Radio className="h-3 w-3" />
          Live
        </span>
        <AnimatePresence initial={false}>
          {opens.map((o) => {
            const m = RARITY_META[o.rarity] ?? RARITY_META.common;
            return (
              <motion.div
                key={o.id}
                layout
                initial={{ opacity: 0, scale: 0.8, x: -20 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                className="flex shrink-0 items-center gap-2 rounded-lg border bg-card/70 py-1 pl-1 pr-2.5"
                style={{ borderColor: `${m.color}44` }}
              >
                <ItemImage src={o.image} alt={o.name} rarity={o.rarity} className="h-8 w-8" />
                <div className="max-w-[120px] text-[10px] leading-tight">
                  <p className="truncate font-semibold" style={{ color: m.color }}>
                    {o.name}
                  </p>
                  <p className="flex gap-1 truncate text-muted">
                    <Who o={o} /> · {timeAgo(o.at)}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Larger live feed block used on the home page. */
export function LiveFeedPanel({ limit = 12 }: { limit?: number }) {
  const opens = useLiveOpens(limit);
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {opens === null && Array.from({ length: limit }).map((_, i) => <div key={i} className="skeleton h-[148px] rounded-xl" />)}
      {opens?.length === 0 && <p className="col-span-full py-8 text-center text-sm text-muted">Nothing opened yet — the live feed fills up as players open packs.</p>}
      <AnimatePresence initial={false}>
        {opens?.map((o) => {
          const m = RARITY_META[o.rarity] ?? RARITY_META.common;
          return (
            <motion.div key={o.id} layout initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} className="rarity-frame relative overflow-hidden rounded-xl border border-line/70 bg-card p-3" data-rarity={o.rarity}>
              <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: m.color }} />
              <ItemImage src={o.image} alt={o.name} rarity={o.rarity} className="mx-auto h-20 w-20" />
              <p className="mt-2 truncate text-xs font-medium">{o.name}</p>
              <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px]">
                <span className="truncate">
                  <Who o={o} />
                </span>
                <span className="shrink-0 text-muted">{timeAgo(o.at)}</span>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
