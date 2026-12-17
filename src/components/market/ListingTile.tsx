'use client';
import Link from 'next/link';
import { Eye, Gavel, Heart } from 'lucide-react';
import { motion } from 'framer-motion';
import { RARITY_META } from '@/lib/rarity';
import { ItemImage } from '@/components/items';
import { Avatar, Coins, cn, timeAgo } from '@/components/ui';
import { Change, Estimate, SerialTag } from './MarketBits';
import { useAuth } from '@/components/providers/AuthProvider';
import type { ListingCard } from '@/lib/types';

/**
 * Marketplace card: art, name, rarity, serial/edition, asking price, market estimate and 7-day movement, seller,
 * listing age, views and open offers, with Buy Now / Make Offer shortcuts (they open the listing page's dialogs).
 */
export function ListingTile({ listing: l, compact, actions = true }: { listing: ListingCard; compact?: boolean; actions?: boolean }) {
  const { me } = useAuth();
  const m = RARITY_META[l.item.rarity];
  const sold = l.status === 'sold';
  const price = sold ? l.soldPrice ?? l.price : l.price;
  const showActions = actions && !compact && l.status === 'active' && me?.user?.uid !== l.sellerUid;
  return (
    <motion.div whileHover={{ y: -3 }} className="rarity-frame group relative flex h-full flex-col overflow-hidden rounded-xl border border-line/80 bg-card transition-colors hover:border-[var(--rc)]/60" data-rarity={l.item.rarity}>
      <div className="absolute inset-x-0 top-0 z-10 h-[2px]" style={{ background: m.color }} />
      <Link href={`/market/listing/${l.id}`} className="flex flex-1 flex-col focus-visible:outline-none" aria-label={`${l.item.name}, ${price.toLocaleString()} coins`}>
        <div className={cn('relative mx-auto grid aspect-square place-items-center', compact ? 'my-2 w-[72%]' : 'my-3 w-[76%]')}>
          <div className="rarity-glow absolute inset-0" />
          <ItemImage src={l.item.image} alt={l.item.name} rarity={l.item.rarity} className="relative h-full w-full transition-transform group-hover:scale-105" />
        </div>
        <div className="mt-auto px-3 pb-3">
          <p className="line-clamp-1 text-[13px] font-medium">{l.item.name}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: m.color }}>
              {m.label}
            </span>
            {!compact && <SerialTag serial={l.item.serial} maxSupply={l.item.maxSupply} edition={l.item.edition} />}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <Coins value={price} className="text-sm" />
            {l.market && !compact && <Change pct={l.market.change7d} label="7-day change" className="text-[11px]" />}
          </div>
          {l.market && !compact && <Estimate value={l.market.estimate} className="mt-0.5" />}
          {!compact && (
            <div className="mt-2 flex items-center gap-1.5 border-t border-line/60 pt-2 text-[11px] text-muted">
              <Avatar src={l.seller.avatar} name={l.seller.username} size={16} />
              <span className="min-w-0 flex-1 truncate">{l.seller.username}</span>
              <span className="shrink-0">{timeAgo(sold ? l.soldAt : l.createdAt)}</span>
            </div>
          )}
          {!compact && (
            <div className="mt-1 flex items-center gap-2.5 text-[11px] text-muted">
              <span className="flex items-center gap-0.5" title="Views">
                <Eye className="h-3 w-3" />
                {l.views}
              </span>
              <span className="flex items-center gap-0.5" title="Favorites">
                <Heart className="h-3 w-3" />
                {l.favorites}
              </span>
              {l.offers && (
                <span className="flex items-center gap-0.5 text-sky" title="Open offers">
                  <Gavel className="h-3 w-3" />
                  {l.offers.count}
                </span>
              )}
            </div>
          )}
        </div>
      </Link>
      {showActions && (
        <div className="grid grid-cols-2 border-t border-line/60 text-[11px] font-semibold">
          <Link href={`/market/listing/${l.id}?action=buy`} className="py-2 text-center text-lime transition-colors hover:bg-lime/10">
            Buy now
          </Link>
          <Link href={`/market/listing/${l.id}?action=offer`} className="border-l border-line/60 py-2 text-center text-soft transition-colors hover:bg-white/5">
            Make offer
          </Link>
        </div>
      )}
      {l.status !== 'active' && <span className="absolute right-2 top-2 z-10 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold uppercase">{l.status}</span>}
    </motion.div>
  );
}
