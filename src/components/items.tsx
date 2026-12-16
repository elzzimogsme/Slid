'use client';
import Link from 'next/link';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { Gem, Heart, Lock, Package } from 'lucide-react';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import { formatOdds } from '@/lib/catalog';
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
}: {
  item: { id: string; name: string; variant?: string | null; rarity: Rarity; image: string; score: number; favorite?: boolean; lock?: { type: string } | null; packName?: string };
  onClick?: () => void;
  count?: number;
  selected?: boolean;
  compact?: boolean;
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
              <Gem className="h-3 w-3" />
              {item.score}
            </span>
          </div>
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

export function PackCard({ pack, priority }: { pack: { id: string; name: string; art: string; cost: number; tags: string[]; items: unknown[]; theme: string; opens?: number }; priority?: boolean }) {
  return (
    <Link href={`/packs/${pack.id}`} onMouseEnter={() => sfx.hover()} onClick={() => sfx.packSelect()} className="group block">
      <motion.div whileHover={{ y: -6 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className="relative">
        <div
          className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-line/70 bg-card"
          style={{ boxShadow: `0 20px 50px -24px ${pack.theme}aa` }}
        >
          <div className="absolute inset-0 opacity-60 transition-opacity group-hover:opacity-90" style={{ background: `radial-gradient(70% 55% at 50% 45%, ${pack.theme}55, transparent 70%)` }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pack.art}
            alt={`${pack.name} pack`}
            loading={priority ? 'eager' : 'lazy'}
            className="relative h-full w-full object-contain p-3 transition-transform duration-500 group-hover:scale-[1.04]"
          />
          <div className="absolute left-3 top-3 flex gap-1.5">
            {pack.tags.includes('new') && <span className="rounded-md bg-lime px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink">New</span>}
            {pack.tags.includes('featured') && <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">Featured</span>}
            {pack.tags.includes('limited') && <span className="rounded-md bg-r-mythic/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Limited</span>}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{pack.name}</p>
            <p className="text-xs text-muted">{pack.items.length} collectibles</p>
          </div>
          <Coins value={pack.cost} className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-sm" />
        </div>
      </motion.div>
    </Link>
  );
}
