'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Check, Clock, Gavel, Repeat, Star, X } from 'lucide-react';
import { Avatar, Button, Coins, EmptyState, Input, Modal, cn, timeAgo } from '@/components/ui';
import { useToast } from '@/components/providers/Toasts';
import { api, ApiError, errMsg, newRequestId } from '@/lib/client/api';
import { computeFees, type FeeConfig } from '@/lib/fees';
import { checkCounter, pctVsAsk, OFFER_STATUS_LABEL } from '@/lib/offers';
import { FeeBreakdown } from './MarketBits';
import type { OfferView } from '@/lib/types';

export type ReceivedOffer = OfferView & {
  buyerProfile: { username: string; avatar: string | null; level: number; purchases: number; trades: number; rating: number | null; badge: string; joined: number | null } | null;
};

export function expiresIn(at: number) {
  const ms = at - Date.now();
  if (ms <= 0) return 'expired';
  const h = Math.floor(ms / 3600_000);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h left`;
  if (h >= 1) return `${h}h left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

/** Runs one offer action with a stable request id (safe to retry after a network error). */
export function useOfferAction(onDone: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const req = useRef<Record<string, string>>({});
  async function run(o: OfferView, action: 'accept' | 'reject' | 'counter' | 'withdraw', body: Record<string, unknown>, ok: string) {
    const key = `${o.id}:${action}:${JSON.stringify(body)}`;
    req.current[key] ??= newRequestId();
    setBusy(`${o.id}:${action}`);
    try {
      await api(`/api/market/offers/${o.id}`, { method: 'POST', body: { action, requestId: req.current[key], ...body } });
      delete req.current[key];
      toast.success(ok);
      onDone();
      return true;
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'offline') delete req.current[key];
      toast.error('That didn’t work', errMsg(e));
      if (e instanceof ApiError && ['offer_changed', 'offer_closed', 'offer_expired', 'listing_unavailable'].includes(e.code)) onDone();
      return false;
    } finally {
      setBusy(null);
    }
  }
  return { busy, run };
}

/** Seller view: every open offer on one listing, best first, with buyer reputation to compare. */
export function OffersReceived({ offers, ask, fees, canAct, onChanged }: { offers: ReceivedOffer[]; ask: number; fees: FeeConfig; canAct: boolean; onChanged: () => void }) {
  const { busy, run } = useOfferAction(onChanged);
  const [accept, setAccept] = useState<ReceivedOffer | null>(null);
  const [counter, setCounter] = useState<{ o: ReceivedOffer; value: string } | null>(null);
  if (!offers.length)
    return <EmptyState icon={<Gavel className="h-6 w-6" />} title="No open offers" body="Collectors can offer below your asking price. Offers show up here and in your notifications." />;
  const best = Math.max(...offers.map((o) => o.amount));
  const counterErr = counter ? checkCounter(Number(counter.value) || 0, counter.o.amount, ask) : null;
  return (
    <>
      <ul className="space-y-2">
        {offers.map((o) => {
          const p = o.buyerProfile;
          const diff = pctVsAsk(o.amount, ask);
          return (
            <li key={o.id} className={cn('rounded-xl border bg-ink/50 p-3', o.amount === best ? 'border-lime/40' : 'border-line/70')}>
              <div className="flex flex-wrap items-center gap-3">
                <Link href={`/u/${o.buyer.username}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Avatar src={o.buyer.avatar} name={o.buyer.username} size={36} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {o.buyer.username}
                      {o.amount === best && offers.length > 1 && <span className="ml-1.5 rounded bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold text-lime">BEST</span>}
                    </p>
                    {p && (
                      <p className="truncate text-[11px] text-muted">
                        {p.badge} · {p.purchases} buys · {p.trades} trades
                        {p.rating !== null && (
                          <>
                            {' '}· <Star className="inline h-3 w-3 fill-warn text-warn" /> {p.rating.toFixed(1)}
                          </>
                        )}
                      </p>
                    )}
                  </div>
                </Link>
                <div className="text-right">
                  <Coins value={o.status === 'countered' ? o.counter : o.amount} className="text-base" />
                  <p className="text-[11px] text-muted">
                    {o.status === 'countered' ? (
                      <>you countered · they offered {o.amount.toLocaleString()}</>
                    ) : (
                      <>
                        <span className="tabular-nums">{diff.toFixed(1)}%</span> vs asking
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="mr-auto flex items-center gap-1 text-[11px] text-muted">
                  <Clock className="h-3 w-3" /> {expiresIn(o.expiresAt)} · {OFFER_STATUS_LABEL[o.status]} · {timeAgo(o.updatedAt)}
                </span>
                {o.status === 'pending' && canAct && (
                  <>
                    <Button size="sm" variant="ghost" loading={busy === `${o.id}:reject`} onClick={() => run(o, 'reject', {}, 'Offer declined')}>
                      <X className="h-3.5 w-3.5" /> Decline
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setCounter({ o, value: String(Math.round((o.amount + ask) / 2)) })}>
                      <Repeat className="h-3.5 w-3.5" /> Counter
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => setAccept(o)}>
                      <Check className="h-3.5 w-3.5" /> Accept
                    </Button>
                  </>
                )}
                {o.status === 'countered' && canAct && (
                  <Button size="sm" variant="ghost" loading={busy === `${o.id}:reject`} onClick={() => run(o, 'reject', {}, 'Offer declined')}>
                    <X className="h-3.5 w-3.5" /> Withdraw counter & decline
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Modal open={!!accept} onClose={() => setAccept(null)} title="Accept this offer?">
        {accept && (
          <>
            <p className="text-sm text-soft">
              {accept.buyer.username} buys your collectible for {accept.amount.toLocaleString()} coins. The sale is final and happens immediately.
            </p>
            <FeeBreakdown className="mt-4" price={accept.amount} via="offer" fees={fees} role="seller" />
            <div className="mt-5 flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={() => setAccept(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                loading={busy === `${accept.id}:accept`}
                onClick={async () => {
                  if (await run(accept, 'accept', { amount: accept.amount }, 'Sold!')) setAccept(null);
                }}
              >
                Accept {accept.amount.toLocaleString()}
              </Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!counter} onClose={() => setCounter(null)} title="Counteroffer">
        {counter && (
          <>
            <p className="text-sm text-soft">
              {counter.o.buyer.username} offered {counter.o.amount.toLocaleString()}. Your asking price is {ask.toLocaleString()}. Propose a price in between; the buyer can accept it, answer with a new amount, or walk away.
            </p>
            <Input className="mt-3" value={counter.value} onChange={(e) => setCounter({ ...counter, value: e.target.value.replace(/\D/g, '').slice(0, 7) })} inputMode="numeric" aria-label="Counteroffer amount" />
            {counterErr && Number(counter.value) > 0 && <p className="mt-1.5 text-xs text-danger">{counterErr}</p>}
            {!counterErr && <FeeBreakdown className="mt-4" price={Number(counter.value)} via="offer" fees={fees} role="seller" />}
            <div className="mt-5 flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={() => setCounter(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                disabled={!!counterErr}
                loading={busy === `${counter.o.id}:counter`}
                onClick={async () => {
                  if (await run(counter.o, 'counter', { amount: Number(counter.value) }, 'Counteroffer sent')) setCounter(null);
                }}
              >
                Send counteroffer
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

/** Buyer view of their own offer on a listing. */
export function MyOfferCard({ offer: o, fees, onRaise, onChanged }: { offer: OfferView; fees: FeeConfig; onRaise: () => void; onChanged: () => void }) {
  const { busy, run } = useOfferAction(onChanged);
  const [confirm, setConfirm] = useState(false);
  const open = o.status === 'pending' || o.status === 'countered';
  const q = o.counter ? computeFees(o.counter, { via: 'offer' }, fees) : null;
  return (
    <div className={cn('rounded-xl border p-3', o.status === 'countered' ? 'border-sky/50 bg-sky/5' : 'border-line/70 bg-ink/40')}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted">Your offer</p>
          <Coins value={o.amount} className="text-lg" />
        </div>
        <div className="text-right text-xs">
          <p className={cn('font-semibold', o.status === 'countered' ? 'text-sky' : o.status === 'completed' ? 'text-lime' : 'text-soft')}>{OFFER_STATUS_LABEL[o.status]}</p>
          {open && <p className="text-muted">{expiresIn(o.expiresAt)}</p>}
        </div>
      </div>
      {o.status === 'countered' && o.counter && (
        <p className="mt-2 text-sm">
          The seller asks <Coins value={o.counter} className="text-sm" /> instead.
        </p>
      )}
      {open && (
        <div className="mt-3 flex flex-wrap gap-2">
          {o.status === 'countered' && (
            <Button size="sm" variant="primary" onClick={() => setConfirm(true)}>
              <Check className="h-3.5 w-3.5" /> Accept {o.counter?.toLocaleString()}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={onRaise}>
            {o.status === 'countered' ? 'Send a new amount' : 'Raise offer'}
          </Button>
          <Button size="sm" variant="ghost" loading={busy === `${o.id}:withdraw`} onClick={() => run(o, 'withdraw', {}, 'Offer withdrawn')}>
            Withdraw
          </Button>
        </div>
      )}
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Accept the counteroffer?">
        {q && o.counter && (
          <>
            <p className="text-sm text-soft">You buy {o.item.name} for {o.counter.toLocaleString()} coins. This is final.</p>
            <FeeBreakdown className="mt-4" price={o.counter} via="offer" fees={fees} role="buyer" />
            <div className="mt-5 flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                loading={busy === `${o.id}:accept`}
                onClick={async () => {
                  if (await run(o, 'accept', { amount: o.counter, buyerTotal: q.buyerTotal }, 'Purchase complete')) setConfirm(false);
                }}
              >
                Pay {q.buyerTotal.toLocaleString()}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
