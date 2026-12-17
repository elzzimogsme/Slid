'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Hash, Info } from 'lucide-react';
import { Button, Coins, Input, Modal, cn } from '@/components/ui';
import { ItemImage } from '@/components/items';
import { api, ApiError, errMsg, newRequestId } from '@/lib/client/api';
import { EDITION_LABEL, formatSerial, type Edition } from '@/lib/editions';
import { DEFAULT_FEES, computeFees, type FeeConfig, type SaleVia } from '@/lib/fees';
import { MIN_OFFER_PCT, checkOfferAmount, minOffer, pctVsAsk } from '@/lib/offers';
import type { ListingCard, OfferView } from '@/lib/types';

// ---------------------------------------------------------------------------------------------
// Live fees (public endpoint, fetched once per page load)
// ---------------------------------------------------------------------------------------------
let feePromise: Promise<FeeConfig> | null = null;
export function useFees(): FeeConfig | null {
  const [fees, setFees] = useState<FeeConfig | null>(null);
  useEffect(() => {
    feePromise ??= api<FeeConfig>('/api/market/fees', { auth: false }).catch(() => {
      feePromise = null;
      return DEFAULT_FEES;
    });
    let alive = true;
    void feePromise.then((f) => alive && setFees(f));
    return () => {
      alive = false;
    };
  }, []);
  return fees;
}

// ---------------------------------------------------------------------------------------------
// Small display pieces
// ---------------------------------------------------------------------------------------------
export function SerialTag({ serial, maxSupply, edition, className }: { serial?: number | null; maxSupply?: number | null; edition?: Edition | string; className?: string }) {
  const text = formatSerial(serial, maxSupply);
  const special = edition && edition !== 'standard';
  if (!text && !special) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-soft', special && 'bg-warn/10 text-warn', className)}>
      {text ? (
        <>
          <Hash className="h-2.5 w-2.5 opacity-70" aria-hidden />
          <span>{text.slice(1)}</span>
        </>
      ) : null}
      {special && <span className={text ? 'opacity-80' : ''}>{text ? '· ' : ''}{EDITION_LABEL[edition as Edition] ?? edition}</span>}
    </span>
  );
}

/** Percentage movement. Up is lime, down is red, and every value also carries an arrow and a sign. */
export function Change({ pct, className, label }: { pct: number | null | undefined; className?: string; label?: string }) {
  if (pct === null || pct === undefined) return <span className={cn('text-muted', className)}>—</span>;
  const up = pct > 0;
  const flat = pct === 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center gap-0.5 tabular-nums font-semibold', flat ? 'text-muted' : up ? 'text-lime' : 'text-danger', className)} aria-label={`${label ?? 'Change'} ${pct > 0 ? '+' : ''}${pct}%`}>
      {!flat && <Icon className="h-3 w-3" aria-hidden />}
      {pct > 0 ? '+' : ''}
      {pct.toFixed(1)}%
    </span>
  );
}

export function Estimate({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined) return <span className={cn('text-[11px] text-muted', className)}>No market data yet</span>;
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] text-muted', className)}>
      Est. <Coins value={value} className="text-[11px] font-semibold text-soft" iconClass="!h-3 !w-3" />
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// Fee breakdown: what the buyer pays and what the seller receives, before anyone confirms.
// ---------------------------------------------------------------------------------------------
export function FeeBreakdown({ price, via, category, fees, role, className }: { price: number; via: SaleVia; category?: string; fees: FeeConfig; role: 'buyer' | 'seller'; className?: string }) {
  const q = computeFees(price, { via, category }, fees);
  return (
    <dl className={cn('space-y-1.5 text-sm', className)}>
      <div className="flex justify-between">
        <dt className="text-muted">{via === 'offer' ? 'Agreed price' : 'Price'}</dt>
        <dd><Coins value={price} /></dd>
      </div>
      {q.buyerFee > 0 && (
        <div className="flex justify-between">
          <dt className="text-muted">Buyer fee ({q.buyerPct}%)</dt>
          <dd><Coins value={q.buyerFee} /></dd>
        </div>
      )}
      {role === 'buyer' ? (
        <div className="flex justify-between border-t border-line/60 pt-1.5 font-semibold">
          <dt>You pay</dt>
          <dd><Coins value={q.buyerTotal} /></dd>
        </div>
      ) : null}
      <div className="flex justify-between">
        <dt className="text-muted">Seller fee ({q.pct}%{via === 'offer' ? ' offer rate' : ''})</dt>
        <dd className="tabular-nums text-muted">−{q.sellerFee.toLocaleString()}</dd>
      </div>
      <div className={cn('flex justify-between', role === 'seller' && 'border-t border-line/60 pt-1.5 font-semibold')}>
        <dt className={role === 'seller' ? '' : 'text-muted'}>{role === 'seller' ? 'You receive' : 'Seller receives'}</dt>
        <dd><Coins value={q.sellerProceeds} /></dd>
      </div>
    </dl>
  );
}

// ---------------------------------------------------------------------------------------------
// Make or raise an offer
// ---------------------------------------------------------------------------------------------
export function OfferDialog({
  open,
  onClose,
  listing,
  fees,
  balance,
  existing,
  estimate,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  listing: ListingCard;
  fees: FeeConfig;
  balance: number;
  existing?: OfferView | null;
  estimate?: number | null;
  onDone: (msg: string) => void;
}) {
  const ask = listing.price;
  const floor = existing ? existing.amount : undefined;
  const ceiling = existing?.status === 'countered' ? existing.counter ?? undefined : undefined;
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef<string | null>(null);
  useEffect(() => {
    if (open) {
      setValue(String(existing ? Math.min(existing.amount + 1, ask - 1) : Math.max(minOffer(ask), Math.round(ask * 0.85))));
      setError(null);
      reqId.current = null;
    }
  }, [open, ask, existing]);
  const amount = Number(value) || 0;
  const invalid = checkOfferAmount(amount, ask, { floor, ceiling });
  const q = computeFees(amount || 0, { via: 'offer' }, fees);
  const diff = pctVsAsk(amount, ask);

  async function submit() {
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    reqId.current ??= newRequestId();
    try {
      if (existing) await api(`/api/market/offers/${existing.id}`, { method: 'POST', body: { action: 'raise', amount, requestId: reqId.current } });
      else await api('/api/market/offers', { method: 'POST', body: { listingId: listing.id, amount, requestId: reqId.current } });
      reqId.current = null;
      onDone(existing ? 'Offer updated' : 'Offer sent');
      onClose();
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'offline') reqId.current = null;
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={existing ? (existing.status === 'countered' ? 'Answer the counteroffer' : 'Raise your offer') : 'Make an offer'}>
      <div className="flex items-center gap-3 rounded-xl bg-ink/60 p-3">
        <ItemImage src={listing.item.image} alt="" rarity={listing.item.rarity} className="h-14 w-14" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{listing.item.name}</p>
          <p className="text-xs text-muted">
            Asking <Coins value={ask} className="text-xs" iconClass="!h-3 !w-3" />
            {estimate != null && (
              <>
                {' '}· est. <Coins value={estimate} className="text-xs" iconClass="!h-3 !w-3" />
              </>
            )}
          </p>
        </div>
      </div>
      {existing?.status === 'countered' && existing.counter && (
        <p className="mt-3 rounded-lg bg-sky/10 px-3 py-2 text-xs text-sky">
          The seller countered at {existing.counter.toLocaleString()} coins. Send a new amount below it, or close this and accept the counteroffer.
        </p>
      )}
      <label htmlFor="offer-amount" className="mt-4 block text-xs text-muted">
        Your offer (Slid Coins)
      </label>
      <Input id="offer-amount" className="mt-1" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 7))} inputMode="numeric" autoFocus />
      <div className="mt-1.5 flex justify-between text-xs">
        <span className={cn('tabular-nums', diff < 0 ? 'text-muted' : 'text-warn')}>
          {amount > 0 ? `${diff > 0 ? '+' : ''}${diff.toFixed(1)}% vs asking` : ' '}
        </span>
        <span className="text-muted">Minimum {minOffer(ask).toLocaleString()} ({MIN_OFFER_PCT}%)</span>
      </div>
      {amount > 0 && <FeeBreakdown className="mt-4" price={amount} via="offer" fees={fees} role="buyer" />}
      <p className="mt-3 flex gap-1.5 text-xs text-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Coins are not held while your offer is open. If the seller accepts, {q.buyerTotal.toLocaleString()} coins are taken from your balance and the collectible moves to you instantly. Offers expire after 48 hours.
      </p>
      {amount > 0 && balance < q.buyerTotal && <p className="mt-2 text-xs text-danger">Your balance ({balance.toLocaleString()}) is too low for this offer.</p>}
      {error && <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      <div className="mt-5 flex gap-2">
        <Button variant="ghost" className="flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" className="flex-1" loading={busy} disabled={!!invalid || balance < q.buyerTotal} onClick={submit}>
          {existing ? 'Send new amount' : 'Send offer'}
        </Button>
      </div>
    </Modal>
  );
}
