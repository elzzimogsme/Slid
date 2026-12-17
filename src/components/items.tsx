'use client';
import Link from 'next/link';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { Gem, Heart, Lock, Package } from 'lucide-react';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import { formatOdds } from '@/lib/catalog';
import { formatSerial } from '@/lib/editions';
import { Coins, RarityBadge, cn } from './ui';
import { sfx } from '@/lib/client/sound';

/** Collectible artwork with a graceful fallback if an image fails to load. */
export function ItemImage({ src, alt, rarity, className, fit = 'contain' }: { src: string; alt: string; rarity?: string; className?: string; fit?: 'contain' | 'cover' }) {
  const [failed, setFailed] = useState(false);
  const color = RARITY_META[(rarity as Rarity) ?? 'common']?.color ?? '#8b98a5';
  if (failed || !src) {
    return (
      <div className={cn('grid place-items-center rounded-lg', className)} style={{ background: `linear-gradient(160deg, ${color}22, transparent)` }} role="img" aria-label={alt}>
        <Package className="h-1/3 w-1/3" style={{ color }} />
      </div>
    );
  }
  return (
    // Artwork is served from /public (self-hosted, stable URLs). Plain <img> keeps decoding off the main thread with lazy loading.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={cn('select-none drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)]', fit === 'contain' ? 'object-contain' : 'object-cover', className)}
    />
  );
}

/** Odds tile shown on pack pages (PackDraw-style): probability, artwork, name, rarity + collection score. */
export function OddsCard({ item, onClick }: { item: { id: string; name: string; variant?: string | null; rarity: Rarity; units: number; image: string; score: number }; onClick?: () => void }) {
  const m = RARITY_META[item.rarity];
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -3 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      className="rarity-frame group relative flex flex-col overflow-hidden rounded-xl border border-line/80 bg-card text-left transition-colors hover:border-[var(--rc)]/60"
      data-rarity={item.rarity}
    >
      <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: `linear-gradient(90deg, transparent, ${m.color}, transparent)` }} />
      <div className="flex items-center justify-between px-3 pt-2.5">
        <span className="text-[11px] font-semibold tabular-nums text-soft">{formatOdds(item.units)}</span>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color, boxShadow: `0 0 8px ${m.color}` }} />
      </div>
      <div className="relative mx-auto my-2 grid aspect-square w-[78%] place-items-center">
        <div className="rarity-glow absolute inset-0 opacity-80 transition-opacity group-hover:opacity-100" />
        {item.rarity === 'ultra' && <div className="rarity-ultra-ring absolute inset-[18%] rounded-full opacity-25 blur-xl" />}
        <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="relative h-full w-full transition-transform duration-300 group-hover:scale-[1.06]" />
      </div>
      <div className="mt-auto px-3 pb-3">
        <p className="line-clamp-1 text-[13px] font-medium text-white" title={item.name}>
          {item.name}
        </p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: m.color }}>
            {m.label}
            {item.variant ? ` · ${item.variant}` : ''}
          </span>
          <span className="flex items-center gap-1 text-[11px] text-muted" title="Collection score (gameplay statistic, not a cash value)">
            <Gem className="h-3 w-3" />
            {item.score.toLocaleString()}
          </span>
        </div>
      </div>
    </motion.button>
  );
}

/** Inventory tile with 3D tilt on hover. */
export function CollectibleCard({
  item,
  onClick,
  count,
  selected,
  compact,
  estimate,
}: {
  item: { id: string; name: string; variant?: string | null; rarity: Rarity; image: string; score: number; favorite?: boolean; lock?: { type: string } | null; packName?: string; serial?: number | null; maxSupply?: number | null };
  onClick?: () => void;
  count?: number;
  selected?: boolean;
  compact?: boolean;
  /** Market estimate per copy (null = not enough sales; undefined = not shown). */
  estimate?: number | null;
}) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const m = RARITY_META[item.rarity];
  return (
    <motion.button
      type="button"
      layoutId={compact ? undefined : `card-${item.id}`}
      onClick={() => {
        sfx.inspect();
        onClick?.();
      }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setTilt({ x: ((e.clientY - r.top) / r.height - 0.5) * -10, y: ((e.clientX - r.left) / r.width - 0.5) * 12 });
      }}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      style={{ transform: `perspective(700px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
      className={cn(
        'rarity-frame group relative flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-[border-color,box-shadow] duration-200',
        selected ? 'border-lime shadow-[0_0_0_2px_rgba(183,245,50,0.35)]' : 'border-line/80 hover:border-[var(--rc)]/70',
      )}
      data-rarity={item.rarity}
    >
      <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: m.color }} />
      <div className={cn('relative mx-auto grid aspect-square place-items-center', compact ? 'my-1.5 w-[80%]' : 'my-3 w-[78%]')}>
        <div className="rarity-glow absolute inset-0" />
        <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="relative h-full w-full" />
        {/* light sweep */}
        <div className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/10 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
      </div>
      <div className={cn('mt-auto', compact ? 'px-2 pb-2' : 'px-3 pb-3')}>
        <p className={cn('line-clamp-1 font-medium', compact ? 'text-[11px]' : 'text-[13px]')}>{item.name}</p>
        {!compact && (
          <div className="mt-1 flex items-center justify-between">
            <RarityBadge rarity={item.rarity} size="xs" />
            <span className="flex items-center gap-1 text-[11px] text-muted">
              {item.serial && (!count || count === 1) ? (
                <span className="tabular-nums">{formatSerial(item.serial, item.maxSupply)}</span>
              ) : (
                <>
                  <Gem className="h-3 w-3" />
                  {item.score}
                </>
              )}
            </span>
          </div>
        )}
        {!compact && estimate !== undefined && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
            {estimate === null ? (
              'No market data'
            ) : (
              <>
                Est. <Coins value={estimate} className="text-[11px] text-soft" iconClass="!h-3 !w-3" />
              </>
            )}
          </p>
        )}
      </div>
      <div className="absolute left-2 top-2 flex gap-1">
        {count && count > 1 && <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white">×{count}</span>}
        {item.lock && (
          <span className="flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-warn" title={item.lock.type === 'listing' ? 'Listed on the marketplace' : 'In a pending trade'}>
            <Lock className="h-2.5 w-2.5" />
            {item.lock.type === 'listing' ? 'Listed' : 'Trade'}
          </span>
        )}
      </div>
      {item.favorite && <Heart className="absolute right-2 top-2 h-3.5 w-3.5 fill-[#ff6b81] text-[#ff6b81]" />}
    </motion.button>
  );
}

export interface PackCardData {
  id: string;
  name: string;
  art: string;
  cost: number;
  tags: string[];
  items: { rarity?: Rarity; units?: number; name?: string }[];
  theme: string;
  opens?: number;
  category?: string;
}

/** Pack tile: the artwork is the hero, lit by the pack's own colour, with the top prize and price in the card. */
export function PackCard({ pack, priority, trending, size = 'md' }: { pack: PackCardData; priority?: boolean; trending?: boolean; size?: 'md' | 'lg' }) {
  const top = [...pack.items].filter((i) => i.units).sort((a, b) => (a.units ?? 0) - (b.units ?? 0))[0];
  const topMeta = top?.rarity ? RARITY_META[top.rarity] : null;
  return (
    <Link href={`/packs/${pack.id}`} onMouseEnter={() => sfx.hover()} onClick={() => sfx.packSelect()} className="group block focus-visible:outline-none" aria-label={`${pack.name}, ${pack.cost} coins`}>
      <motion.div
        whileHover={{ y: -6 }}
        transition={{ type: 'spring', stiffness: 300, damping: 22 }}
        className="relative overflow-hidden rounded-2xl border border-line/70 bg-card transition-[border-color,box-shadow] duration-300 group-hover:border-white/15 group-focus-visible:ring-2 group-focus-visible:ring-lime"
        style={{ boxShadow: `0 24px 60px -30px ${pack.theme}cc` }}
      >
        <div className="absolute inset-0 opacity-70 transition-opacity duration-300 group-hover:opacity-100" style={{ background: `radial-gradient(75% 55% at 50% 40%, ${pack.theme}50, transparent 72%)` }} />
        <div className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${pack.theme}aa, transparent)` }} />
        <div className={cn('relative', size === 'lg' ? 'aspect-[4/5]' : 'aspect-[5/6]')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pack.art}
            alt={`${pack.name} pack`}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            className="absolute inset-0 h-full w-full object-contain p-5 drop-shadow-[0_24px_30px_rgba(0,0,0,0.55)] transition-transform duration-500 ease-out group-hover:-rotate-2 group-hover:scale-[1.06]"
          />
          {/* light sweep */}
          <div className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/[0.07] to-transparent transition-transform duration-1000 group-hover:translate-x-full" />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            {pack.tags.includes('new') && <span className="rounded-md bg-lime px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink">New</span>}
            {trending && <span className="rounded-md bg-[#ff7a45] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Trending</span>}
            {pack.tags.includes('featured') && <span className="rounded-md bg-black/45 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">Featured</span>}
            {pack.tags.includes('limited') && <span className="rounded-md bg-r-mythic/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Limited</span>}
          </div>
          {topMeta && top?.units ? (
            <span
              className="absolute right-3 top-3 rounded-md bg-black/45 px-2 py-0.5 text-[10px] font-bold tabular-nums backdrop-blur"
              style={{ color: topMeta.color }}
              title={`Rarest collectible: ${top.name ?? topMeta.label} (${formatOdds(top.units)})`}
            >
              {formatOdds(top.units)}
            </span>
          ) : null}
        </div>
        <div className="relative flex items-center justify-between gap-3 border-t border-white/[0.06] bg-ink-2/70 px-4 py-3 backdrop-blur">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold leading-tight">{pack.name}</p>
            <p className="mt-0.5 text-xs text-muted">
              {pack.items.length} collectibles{pack.opens ? ` · ${pack.opens.toLocaleString()} opened` : ''}
            </p>
          </div>
          <span className="relative h-8 shrink-0 overflow-hidden">
            <span className="flex h-8 items-center rounded-lg bg-white/[0.07] px-2.5 transition-transform duration-300 group-hover:-translate-y-full">
              <Coins value={pack.cost} className="text-sm" />
            </span>
            <span className="absolute inset-x-0 top-full flex h-8 items-center justify-center rounded-lg bg-lime px-3 text-sm font-semibold text-ink transition-transform duration-300 group-hover:-translate-y-full">Open</span>
          </span>
        </div>
      </motion.div>
    </Link>
  );
}
