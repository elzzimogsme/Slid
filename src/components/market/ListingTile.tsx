'use client';
import Link from 'next/link';
import { Eye, Heart } from 'lucide-react';
import { motion } from 'framer-motion';
import { RARITY_META } from '@/lib/rarity';
import { ItemImage } from '@/components/items';
import { Avatar, Coins, cn } from '@/components/ui';
import type { ListingCard } from '@/lib/types';

export function ListingTile({ listing: l, compact }: { listing: ListingCard; compact?: boolean }) {
  const m = RARITY_META[l.item.rarity];
  return (
    <Link href={`/market/listing/${l.id}`} className="group block">
      <motion.div whileHover={{ y: -3 }} className="rarity-frame relative flex h-full flex-col overflow-hidden rounded-xl border border-line/80 bg-card transition-colors hover:border-[var(--rc)]/60" data-rarity={l.item.rarity}>
        <div className="absolute inset-x-0 top-0 h-[2px]" style={{ background: m.color }} />
        <div className={cn('relative mx-auto grid aspect-square place-items-center', compact ? 'my-2 w-[72%]' : 'my-3 w-[76%]')}>
          <div className="rarity-glow absolute inset-0" />
          <ItemImage src={l.item.image} alt={l.item.name} rarity={l.item.rarity} className="relative h-full w-full transition-transform group-hover:scale-105" />
        </div>
        <div className="mt-auto px-3 pb-3">
          <p className="line-clamp-1 text-[13px] font-medium">{l.item.name}</p>
          <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: m.color }}>
            {m.label}
          </p>
          <div className="mt-2 flex items-center justify-between">
            <Coins value={l.price} className="text-sm" />
            {!compact && (
              <span className="flex items-center gap-2 text-[11px] text-muted">
                <span className="flex items-center gap-0.5">
                  <Heart className="h-3 w-3" />
                  {l.favorites}
                </span>
                <span className="flex items-center gap-0.5">
                  <Eye className="h-3 w-3" />
                  {l.views}
                </span>
              </span>
            )}
          </div>
          {!compact && (
            <div className="mt-2 flex items-center gap-1.5 border-t border-line/60 pt-2 text-[11px] text-muted">
              <Avatar src={l.seller.avatar} name={l.seller.username} size={16} />
              <span className="truncate">{l.seller.username}</span>
            </div>
          )}
        </div>
        {l.status !== 'active' && <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold uppercase">{l.status}</span>}
      </motion.div>
    </Link>
  );
}
