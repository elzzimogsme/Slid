'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import { useToast } from '@/components/providers/Toasts';
import { Button, Card, Coins, EmptyState, ErrorBox, Input, Modal, SectionTitle, Skeleton, Textarea, Toggle, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { CATEGORIES } from '@/lib/catalog';
import { FEE_LIMITS, computeFees, type FeeConfig } from '@/lib/fees';

function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<T>(url)
      .then(setData)
      .catch((e) => setError(errMsg(e)));
  }, [url]);
  useEffect(load, [load]);
  return { data, error, load };
}

interface Period {
  sales: number;
  viaOffers: number;
  volume: number;
  fees: number;
  flagged: number;
  excluded: number;
}
interface Overview {
  day: Period;
  week: Period;
  month: Period;
  activeListings: number;
  openOffers: number;
  openFlags: number;
  monthCapped: boolean;
}

export function MarketOverviewCard() {
  const { data: d, error, load } = useLoad<Overview>('/api/admin/market/overview');
  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!d) return <Skeleton className="h-48" />;
  const rows: [string, (p: Period) => React.ReactNode][] = [
    ['Sales', (p) => p.sales.toLocaleString()],
    ['through offers', (p) => p.viaOffers.toLocaleString()],
    ['Volume', (p) => <Coins value={p.volume} />],
    ['Fees collected (removed from circulation)', (p) => <Coins value={p.fees} />],
    ['Flagged sales', (p) => p.flagged.toLocaleString()],
    ['left out of valuations', (p) => p.excluded.toLocaleString()],
  ];
  return (
    <Card className="p-4">
      <SectionTitle title="Market overview" sub="Completed sales in Slid Coins. Fees are deducted from coins in circulation, not paid to anyone." />
      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-lg bg-ink/60 p-3">
          <p className="text-xs text-muted">Active listings</p>
          <p className="text-xl font-bold tabular-nums">{d.activeListings.toLocaleString()}</p>
        </div>
        <div className="rounded-lg bg-ink/60 p-3">
          <p className="text-xs text-muted">Open offers</p>
          <p className="text-xl font-bold tabular-nums">{d.openOffers.toLocaleString()}</p>
        </div>
        <div className={cn('rounded-lg p-3', d.openFlags ? 'bg-warn/10' : 'bg-ink/60')}>
          <p className="text-xs text-muted">Flags to review</p>
          <p className={cn('text-xl font-bold tabular-nums', d.openFlags > 0 && 'text-warn')}>{d.openFlags.toLocaleString()}</p>
        </div>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead className="text-left text-[11px] uppercase tracking-wider text-muted">
            <tr>
              <th className="py-1.5 font-medium" />
              <th className="py-1.5 text-right font-medium">24 hours</th>
              <th className="py-1.5 text-right font-medium">7 days</th>
              <th className="py-1.5 text-right font-medium">30 days{d.monthCapped ? '*' : ''}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, f]) => (
              <tr key={label} className="border-t border-line/60">
                <td className={cn('py-1.5', label === label.toLowerCase() ? 'pl-4 text-xs text-muted' : 'text-soft')}>{label}</td>
                <td className="py-1.5 text-right tabular-nums">{f(d.day)}</td>
                <td className="py-1.5 text-right tabular-nums">{f(d.week)}</td>
                <td className="py-1.5 text-right tabular-nums">{f(d.month)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.monthCapped && <p className="mt-1 text-[11px] text-muted">* the newest 2,000 sales only</p>}
      </div>
    </Card>
  );
}

export function FeeSettingsCard() {
  const toast = useToast();
  const { data, error, load } = useLoad<FeeConfig>('/api/admin/market/fees');
  const [f, setF] = useState<FeeConfig | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) setF(data);
  }, [data]);
  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!f) return <Skeleton className="h-48" />;
  const num = (v: string) => (v === '' ? NaN : Number(v));
  async function save() {
    if (!f) return;
    if (!confirm('Change marketplace fees? Players see the new fees immediately, and sales already in progress are re-checked against them.')) return;
    setBusy(true);
    try {
      const saved = await api<FeeConfig>('/api/admin/market/fees', { method: 'POST', body: f });
      setF(saved);
      toast.success('Fees updated', 'The change is in the audit log.');
    } catch (e) {
      toast.error('Fees not saved', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const field = (label: string, key: 'salePct' | 'offerPct' | 'minFee' | 'buyerPct', hint: string, max: number) => (
    <label className="block">
      <span className="text-xs text-muted">{label}</span>
      <Input className="mt-1" inputMode="decimal" value={Number.isNaN(f[key]) ? '' : String(f[key])} onChange={(e) => setF({ ...f, [key]: num(e.target.value.replace(/[^\d.]/g, '')) })} />
      <span className="text-[11px] text-muted">
        {hint} (max {max})
      </span>
    </label>
  );
  const ex = computeFees(1000, { via: 'buy' }, f);
  const exOffer = computeFees(1000, { via: 'offer' }, f);
  return (
    <Card className="p-4">
      <SectionTitle title="Marketplace fees" sub="Shown to players before every purchase, offer and listing, and in the Marketplace Rules." />
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {field('Buy Now commission (%)', 'salePct', 'charged to the seller', FEE_LIMITS.pct.max)}
        {field('Offer sale commission (%)', 'offerPct', 'when an offer or counteroffer is accepted', FEE_LIMITS.pct.max)}
        {field('Minimum fee (coins)', 'minFee', 'whole coins, never more than the price', FEE_LIMITS.minFee.max)}
        {field('Buyer fee (%)', 'buyerPct', 'added on top for the buyer, 0 = off', FEE_LIMITS.buyerPct.max)}
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm text-soft">Category overrides for Buy Now ({Object.keys(f.categoryPct).length})</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {CATEGORIES.map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <span className="w-28 truncate text-muted">{c}</span>
              <Input
                inputMode="decimal"
                placeholder={`${f.salePct}`}
                value={f.categoryPct[c] ?? ''}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d.]/g, '');
                  const next = { ...f.categoryPct };
                  if (v === '') delete next[c];
                  else next[c] = Number(v);
                  setF({ ...f, categoryPct: next });
                }}
              />
            </label>
          ))}
        </div>
      </details>
      <p className="mt-3 text-xs text-muted">
        Example on a 1,000-coin sale: Buy Now seller receives {ex.sellerProceeds.toLocaleString()} (fee {ex.sellerFee}); through an offer the seller receives {exOffer.sellerProceeds.toLocaleString()} (fee {exOffer.sellerFee}); the buyer pays {ex.buyerTotal.toLocaleString()}.
      </p>
      <div className="mt-3 flex justify-end">
        <Button variant="primary" loading={busy} onClick={save}>
          <Save className="h-4 w-4" /> Save fees
        </Button>
      </div>
    </Card>
  );
}

interface Flag {
  id: string;
  transactionId: string;
  listingId: string;
  itemId: string;
  itemName: string;
  seller: string;
  buyer: string;
  price: number;
  estimate: number | null;
  excluded: boolean;
  status: string;
  flags: { id: string; label: string }[];
  note: string | null;
  at: number;
}

export function FlagQueueCard() {
  const toast = useToast();
  const [status, setStatus] = useState<'open' | 'reviewed' | 'dismissed' | 'escalated'>('open');
  const { data, error, load } = useLoad<{ flags: Flag[] }>(`/api/admin/market/flags?status=${status}`);
  const [act, setAct] = useState<{ flag: Flag; status: 'reviewed' | 'dismissed' | 'escalated'; note: string; include: boolean } | null>(null);
  async function submit() {
    if (!act) return;
    try {
      await api(`/api/admin/market/flags/${act.flag.id}`, { method: 'POST', body: { status: act.status, note: act.note, includeInValuation: act.include } });
      toast.success('Review saved');
      setAct(null);
      load();
    } catch (e) {
      toast.error('Not saved', errMsg(e));
    }
  }
  return (
    <Card className="p-4">
      <SectionTitle
        title="Flagged sales"
        sub="Automatic signals for a person to check: wash trading between the same pair, round trips back to a recent owner, extreme prices, brand-new accounts. A flag is not proof, and nothing is reversed automatically."
      />
      <div className="mt-3 flex gap-1.5">
        {(['open', 'escalated', 'reviewed', 'dismissed'] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={cn('rounded-lg px-3 py-1 text-xs font-semibold capitalize', status === s ? 'bg-lime text-ink' : 'bg-card-2 text-soft')}>
            {s}
          </button>
        ))}
      </div>
      {error ? (
        <div className="mt-3">
          <ErrorBox message={error} onRetry={load} />
        </div>
      ) : !data ? (
        <Skeleton className="mt-3 h-24" />
      ) : !data.flags.length ? (
        <div className="mt-3">
          <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title={`No ${status} flags`} />
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.flags.map((f) => (
            <li key={f.id} className="rounded-lg bg-ink/60 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/market/listing/${f.listingId}`} className="font-semibold hover:underline">
                  {f.itemName}
                </Link>
                <span className="text-muted">
                  <Link href={`/u/${f.seller}`} className="hover:text-white">{f.seller}</Link> → <Link href={`/u/${f.buyer}`} className="hover:text-white">{f.buyer}</Link>
                </span>
                <Coins value={f.price} className="ml-auto" />
                <span className="text-xs text-muted">est. {f.estimate?.toLocaleString() ?? '—'}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {f.flags.map((x) => (
                  <span key={x.id} className="rounded bg-warn/15 px-1.5 py-0.5 text-[11px] font-semibold text-warn" title={x.label}>
                    {x.label}
                  </span>
                ))}
                <span className="text-[11px] text-muted">{f.excluded ? 'left out of valuations' : 'counted in valuations'} · {timeAgo(f.at)}</span>
              </div>
              {f.note && <p className="mt-1.5 text-xs text-soft">Note: {f.note}</p>}
              {status !== 'reviewed' && status !== 'dismissed' && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => setAct({ flag: f, status: 'dismissed', note: '', include: true })}>
                    Looks fine
                  </Button>
                  <Button size="sm" onClick={() => setAct({ flag: f, status: 'reviewed', note: '', include: !f.excluded })}>
                    Mark reviewed
                  </Button>
                  {status === 'open' && (
                    <Button size="sm" variant="danger" onClick={() => setAct({ flag: f, status: 'escalated', note: '', include: false })}>
                      Escalate
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!act} onClose={() => setAct(null)} title="Review flagged sale">
        {act && (
          <>
            <p className="text-sm text-muted">
              {act.status === 'dismissed' ? 'The sale looks legitimate.' : act.status === 'escalated' ? 'Needs a closer look (use the user tools to restrict accounts if warranted).' : 'Checked.'} Your note is saved with the flag and in the audit log.
            </p>
            <Textarea className="mt-3" rows={3} value={act.note} onChange={(e) => setAct({ ...act, note: e.target.value.slice(0, 500) })} placeholder="What did you find? (required)" />
            <div className="mt-3">
              <Toggle checked={act.include} onChange={(v) => setAct({ ...act, include: v })} label="Count this sale in the market estimate" description="Turn off to keep it out of price history and valuations." />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button onClick={() => setAct(null)}>Cancel</Button>
              <Button variant="primary" disabled={act.note.trim().length < 3} onClick={submit}>
                Save review
              </Button>
            </div>
          </>
        )}
      </Modal>
    </Card>
  );
}
