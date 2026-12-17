'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Bell, Clock, Gavel, Trash2 } from 'lucide-react';
import { ItemImage } from '@/components/items';
import { Avatar, Button, Card, Coins, EmptyState, Input, RarityBadge, cn, timeAgo } from '@/components/ui';
import { useToast } from '@/components/providers/Toasts';
import { api, errMsg } from '@/lib/client/api';
import { OFFER_STATUS_LABEL, pctVsAsk } from '@/lib/offers';
import { formatSerial } from '@/lib/editions';
import { expiresIn } from './OffersPanel';
import type { OfferView } from '@/lib/types';
import type { Rarity } from '@/lib/rarity';

export interface SellerStats {
  active: number;
  paused: number;
  views: number;
  favorites: number;
  sales: number;
  revenue: number;
  feesPaid: number;
  averageSale: number | null;
  medianHoursToSell: number | null;
  offersWaiting: number;
  viaOffers: number;
}
export interface BuyerStats {
  purchases: number;
  spent: number;
  openOffers: number;
  countersWaiting: number;
  favorites: number;
}

function Stat({ label, value, hint, highlight }: { label: string; value: React.ReactNode; hint?: string; highlight?: boolean }) {
  return (
    <div className={cn('rounded-xl border bg-card/40 px-4 py-3', highlight ? 'border-sky/50' : 'border-line/70')}>
      <p className="text-[11px] uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

export function SellerOverview({ s, goOffers }: { s: SellerStats; goOffers: () => void }) {
  return (
    <section>
      <h2 className="text-lg font-bold">Seller center</h2>
      <p className="text-xs text-muted">Totals from your completed marketplace sales. Amounts are Slid Coins (no cash value).</p>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Active listings" value={s.active} hint={s.paused ? `${s.paused} paused` : undefined} />
        <Stat label="Views on active" value={s.views.toLocaleString()} hint={`${s.favorites} favorites`} />
        <Stat label="Items sold" value={s.sales} hint={s.viaOffers ? `${s.viaOffers} through offers` : undefined} />
        <Stat label="Earned" value={<Coins value={s.revenue} />} hint={`after ${s.feesPaid.toLocaleString()} in fees`} />
        <Stat label="Average sale" value={<Coins value={s.averageSale} />} />
        <Stat label="Typical time to sell" value={s.medianHoursToSell === null ? '—' : s.medianHoursToSell < 1 ? '< 1h' : s.medianHoursToSell < 48 ? `${s.medianHoursToSell}h` : `${Math.round(s.medianHoursToSell / 24)}d`} hint="median" />
        <button onClick={goOffers} className="text-left">
          <Stat label="Offers waiting on you" value={s.offersWaiting} highlight={s.offersWaiting > 0} hint={s.offersWaiting ? 'Answer before they expire →' : undefined} />
        </button>
      </div>
    </section>
  );
}

export function BuyerOverview({ b, goOffers }: { b: BuyerStats; goOffers: () => void }) {
  return (
    <section>
      <h2 className="text-lg font-bold">Buyer dashboard</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Purchases" value={b.purchases} />
        <Stat label="Spent" value={<Coins value={b.spent} />} />
        <button onClick={goOffers} className="text-left">
          <Stat label="Open offers" value={b.openOffers} highlight={b.countersWaiting > 0} hint={b.countersWaiting ? `${b.countersWaiting} counteroffer${b.countersWaiting === 1 ? '' : 's'} to answer →` : undefined} />
        </button>
        <Stat label="Favorited listings" value={b.favorites} />
      </div>
    </section>
  );
}

/** One row per offer, made or received. Opens the listing, where every action happens. */
export function OfferRows({ offers, side }: { offers: OfferView[]; side: 'made' | 'received' }) {
  if (!offers.length)
    return (
      <EmptyState
        icon={<Gavel className="h-7 w-7" />}
        title={side === 'made' ? 'No offers made' : 'No offers received'}
        body={side === 'made' ? 'Use Make offer on any listing to propose a lower price.' : 'Offers on your listings appear here.'}
      />
    );
  return (
    <Card className="divide-y divide-line/70">
      {offers.map((o) => {
        const open = o.status === 'pending' || o.status === 'countered';
        const yourTurn = (side === 'received' && o.status === 'pending') || (side === 'made' && o.status === 'countered');
        const other = side === 'made' ? o.seller.username : o.buyer.username;
        return (
          <Link key={o.id} href={`/market/listing/${o.listingId}${side === 'received' ? '?tab=offers' : ''}`} className="flex items-center gap-3 p-3 hover:bg-white/[0.02]">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-card-2">
              <ItemImage src={o.item.image} alt="" rarity={o.item.rarity} className="h-10 w-10" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 font-medium">
                {o.item.name}
                {o.item.serial ? <span className="ml-1.5 text-xs font-normal text-muted">{formatSerial(o.item.serial, o.item.maxSupply)}</span> : null}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <span className="flex items-center gap-1">
                  <Avatar src={side === 'received' ? o.buyer.avatar : null} name={other} size={14} /> {other}
                </span>
                <span>asking {o.askPrice.toLocaleString()}</span>
                {open && (
                  <span className="flex items-center gap-0.5">
                    <Clock className="h-3 w-3" /> {expiresIn(o.expiresAt)}
                  </span>
                )}
                {!open && <span>{timeAgo(o.updatedAt)}</span>}
              </p>
            </div>
            <div className="text-right">
              <Coins value={o.status === 'countered' ? o.counter : o.amount} className="text-sm" />
              <p className={cn('text-[11px] font-semibold', yourTurn ? 'text-sky' : o.status === 'completed' ? 'text-lime' : 'text-muted')}>
                {yourTurn ? 'Your turn' : OFFER_STATUS_LABEL[o.status]}
                {o.status === 'pending' && <span className="ml-1 font-normal tabular-nums">({pctVsAsk(o.amount, o.askPrice).toFixed(0)}%)</span>}
              </p>
            </div>
          </Link>
        );
      })}
    </Card>
  );
}

export interface Alert {
  itemId: string;
  name: string;
  image: string;
  rarity: Rarity;
  below: number;
  lastFiredAt: number | null;
}

export function AlertsList({ alerts, onChanged }: { alerts: Alert[]; onChanged: () => void }) {
  const toast = useToast();
  const [edit, setEdit] = useState<Record<string, string>>({});
  async function save(itemId: string, below: number | null) {
    try {
      await api('/api/market/alerts', { method: 'POST', body: { itemId, below } });
      toast.success(below === null ? 'Alert removed' : 'Alert updated');
      onChanged();
    } catch (e) {
      toast.error('Could not update alert', errMsg(e));
    }
  }
  if (!alerts.length)
    return (
      <EmptyState
        icon={<Bell className="h-7 w-7" />}
        title="No price alerts"
        body="Open any collectible’s page and set a target price. You get one notification when it is listed at or below that price (at most once every 6 hours per item)."
      />
    );
  return (
    <Card className="divide-y divide-line/70">
      {alerts.map((a) => (
        <div key={a.itemId} className="flex flex-wrap items-center gap-3 p-3">
          <Link href={`/item/${a.itemId}`} className="flex min-w-0 flex-1 items-center gap-3">
            <ItemImage src={a.image} alt="" rarity={a.rarity} className="h-11 w-11" />
            <div className="min-w-0">
              <p className="truncate font-medium">{a.name}</p>
              <div className="flex items-center gap-2 text-xs text-muted">
                <RarityBadge rarity={a.rarity} size="xs" />
                {a.lastFiredAt ? `last alerted ${timeAgo(a.lastFiredAt)}` : 'not triggered yet'}
              </div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">at or below</span>
            <Input
              className="w-28"
              value={edit[a.itemId] ?? String(a.below)}
              onChange={(e) => setEdit({ ...edit, [a.itemId]: e.target.value.replace(/\D/g, '').slice(0, 7) })}
              inputMode="numeric"
              aria-label={`Alert price for ${a.name}`}
            />
            <Button size="sm" disabled={!edit[a.itemId] || Number(edit[a.itemId]) === a.below} onClick={() => save(a.itemId, Number(edit[a.itemId]))}>
              Save
            </Button>
            <button onClick={() => save(a.itemId, null)} className="rounded-md p-1.5 text-muted hover:bg-card-2 hover:text-danger" aria-label={`Remove alert for ${a.name}`}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
    </Card>
  );
}
