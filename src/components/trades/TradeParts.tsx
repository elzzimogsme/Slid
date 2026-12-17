'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check, Lock, Search } from 'lucide-react';
import { ItemImage } from '@/components/items';
import { Coins, EmptyState, ErrorBox, Input, RarityBadge, Select, Skeleton, cn } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { RARITY_META, rarityRank } from '@/lib/rarity';
import { TRADE_MAX_COINS, TRADE_MAX_ITEMS } from '@/lib/limits';
import type { InvItem } from '@/lib/types';
import type { Rarity } from '@/lib/rarity';

export type TradeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'completed' | 'disputed';
export interface TradeItem {
  inventoryId: string;
  itemId: string;
  name: string;
  variant: string | null;
  image: string;
  rarity: Rarity;
  score: number;
  packName: string;
}
export interface TradeSide {
  items: TradeItem[];
  coins: number;
}
export interface TradeView {
  id: string;
  status: TradeStatus;
  direction: 'incoming' | 'outgoing';
  from: { uid: string; username: string; avatar: string | null };
  to: { uid: string; username: string; avatar: string | null };
  offer: TradeSide;
  request: TradeSide;
  message: string;
  revision: number;
  confirmations: Record<string, number>;
  lastActor: string;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  completedAt: number | null;
}

/** "You give / you get" from the viewer's side, whichever way the trade was created. */
export function sidesFor(t: TradeView, uid: string) {
  const amFrom = t.from.uid === uid;
  return { give: amFrom ? t.offer : t.request, get: amFrom ? t.request : t.offer, other: amFrom ? t.to : t.from };
}

const STATUS: Record<TradeStatus, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-sky/15 text-sky' },
  accepted: { label: 'Accepted', cls: 'bg-lime/15 text-lime' },
  completed: { label: 'Completed', cls: 'bg-lime/15 text-lime' },
  declined: { label: 'Declined', cls: 'bg-danger/15 text-danger' },
  cancelled: { label: 'Cancelled', cls: 'bg-line text-muted' },
  expired: { label: 'Expired', cls: 'bg-line text-muted' },
  disputed: { label: 'Disputed', cls: 'bg-warn/15 text-warn' },
};
export function TradeStatusBadge({ status }: { status: TradeStatus }) {
  const s = STATUS[status];
  return <span className={cn('rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider', s.cls)}>{s.label}</span>;
}

/** Read-only view of one side of a trade. */
export function SideView({ title, side, tone }: { title: string; side: TradeSide; tone: 'give' | 'get' }) {
  const score = side.items.reduce((a, i) => a + (i.score ?? 0), 0);
  return (
    <div className={cn('rounded-2xl border p-4', tone === 'give' ? 'border-danger/25 bg-danger/[0.04]' : 'border-lime/25 bg-lime/[0.04]')}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-soft">{title}</h3>
        <span className="text-xs text-muted">Collection score {score.toLocaleString()}</span>
      </div>
      {side.items.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {side.items.map((i) => (
            <div key={i.inventoryId} className="rarity-frame rounded-xl border border-line bg-card p-2" data-rarity={i.rarity}>
              <ItemImage src={i.image} alt={i.name} rarity={i.rarity} className="mx-auto aspect-square w-[80%]" />
              <p className="mt-1 line-clamp-1 text-[11px] font-medium">{i.name}</p>
              <p className="text-[10px] font-semibold uppercase" style={{ color: RARITY_META[i.rarity]?.color }}>
                {RARITY_META[i.rarity]?.label}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="py-3 text-sm text-muted">No collectibles</p>
      )}
      {side.coins > 0 && (
        <div className="mt-3 flex items-center justify-between rounded-lg bg-ink/50 px-3 py-2 text-sm">
          <span className="text-muted">Slid Coins</span>
          <Coins value={side.coins} />
        </div>
      )}
    </div>
  );
}

/**
 * Selectable inventory grid for building or changing an offer.
 * Items locked by another listing or trade can't be chosen; items locked by `tradeId` can.
 */
export function InventoryPicker({
  username,
  selected,
  onToggle,
  tradeId,
  label,
}: {
  username: string | null;
  selected: string[];
  onToggle: (item: InvItem) => void;
  tradeId?: string;
  label: string;
}) {
  const [items, setItems] = useState<InvItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [rarity, setRarity] = useState('');

  useEffect(() => {
    if (!username) return;
    setItems(null);
    setError(null);
    api<{ items: InvItem[] }>(`/api/users/${encodeURIComponent(username)}/inventory`)
      .then((r) => setItems(r.items))
      .catch((e) => setError(errMsg(e)));
  }, [username]);

  const shown = useMemo(() => {
    if (!items) return [];
    const ql = q.trim().toLowerCase();
    return items
      .filter((i) => (!ql || i.name.toLowerCase().includes(ql)) && (!rarity || i.rarity === rarity))
      .sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || b.score - a.score);
  }, [items, q, rarity]);

  return (
    <div className="flex min-h-0 flex-col rounded-2xl border border-line bg-card/60 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{label}</h3>
        <span className="text-xs text-muted">
          {selected.length}/{TRADE_MAX_ITEMS} selected
        </span>
      </div>
      <div className="mb-2 flex gap-2">
        <Input icon={<Search className="h-4 w-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="flex-1" />
        <Select value={rarity} onChange={(e) => setRarity(e.target.value)} className="w-32">
          <option value="">All rarities</option>
          {Object.entries(RARITY_META).map(([k, m]) => (
            <option key={k} value={k}>
              {m.label}
            </option>
          ))}
        </Select>
      </div>
      {!username ? (
        <p className="py-10 text-center text-sm text-muted">Choose a player first.</p>
      ) : error ? (
        <ErrorBox message={error} />
      ) : !items ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      ) : !shown.length ? (
        <EmptyState icon={<Search className="h-6 w-6" />} title="No collectibles" body={items.length ? 'Nothing matches the filters.' : 'This inventory is empty.'} />
      ) : (
        <div className="grid max-h-[420px] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
          {shown.map((i) => {
            const on = selected.includes(i.id);
            const locked = !!i.lock && i.lock.id !== tradeId;
            return (
              <button
                key={i.id}
                disabled={locked || (!on && selected.length >= TRADE_MAX_ITEMS)}
                onClick={() => onToggle(i)}
                className={cn(
                  'rarity-frame relative rounded-xl border bg-card p-2 text-left transition-all disabled:cursor-not-allowed disabled:opacity-40',
                  on ? 'border-lime ring-2 ring-lime/40' : 'border-line hover:border-line-2',
                )}
                data-rarity={i.rarity}
                title={locked ? 'Listed or in another pending trade' : i.name}
              >
                {on && (
                  <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-lime text-ink">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
                {locked && <Lock className="absolute right-1.5 top-1.5 h-4 w-4 text-muted" />}
                <ItemImage src={i.image} alt={i.name} rarity={i.rarity} className="mx-auto aspect-square w-[80%]" />
                <p className="mt-1 line-clamp-1 text-[11px] font-medium">{i.name}</p>
                <RarityBadge rarity={i.rarity} size="xs" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CoinField({ value, onChange, label, max }: { value: string; onChange: (v: string) => void; label: string; max?: number }) {
  const limit = Math.min(max ?? TRADE_MAX_COINS, TRADE_MAX_COINS);
  const n = Number(value || 0);
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted">{label}</span>
      <Input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))} placeholder="0" />
      {n > limit && <span className="text-xs text-danger">Up to {limit.toLocaleString()} coins.</span>}
    </label>
  );
}
