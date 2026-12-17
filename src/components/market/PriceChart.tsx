'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Table2 } from 'lucide-react';
import { Coins, cn } from '@/components/ui';
import { estimateAt, type SalePoint } from '@/lib/valuation';

/**
 * Price history from completed sales only: each sale is a dot, the market estimate (same rules as the server) is a
 * line, and nothing is drawn where there is no data. Colors were checked with the dataviz palette validator against
 * the card surface (#161f29): lightness band, colour-blind separation and 3:1 contrast all pass.
 */
const SALE = '#4c9bff';
const EST = '#7aa81a';
const SURFACE = '#161f29';
const GRID = '#2d3a47';
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const RANGES = [
  { k: '24h', ms: DAY },
  { k: '7d', ms: 7 * DAY },
  { k: '30d', ms: 30 * DAY },
  { k: '90d', ms: 90 * DAY },
  { k: 'All', ms: 0 },
] as const;
type RangeKey = (typeof RANGES)[number]['k'];

function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(Math.round(v));
  if (out[out.length - 1] < max) out.push(Math.round(out[out.length - 1] + step));
  return out;
}
const fmtAxis = (v: number) => (v >= 10_000 ? `${Math.round(v / 1000)}K` : v.toLocaleString());
const fmtDate = (t: number, span: number) =>
  span <= 2 * DAY ? new Date(t).toLocaleTimeString([], { hour: 'numeric' }) : new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', ...(span > 300 * DAY ? { year: '2-digit' } : {}) });

export function PriceChart({ history }: { history: { price: number; at: number }[] }) {
  const [range, setRange] = useState<RangeKey>('30d');
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const sales: SalePoint[] = useMemo(() => history.map((h) => ({ price: h.price, at: h.at })).sort((a, b) => a.at - b.at), [history]);
  const now = useMemo(() => Date.now(), []);
  const r = RANGES.find((x) => x.k === range)!;
  const from = r.ms ? now - r.ms : Math.min(sales[0]?.at ?? now - DAY, now - DAY);
  const inRange = sales.filter((s) => s.at >= from);
  // Estimate line: sampled across the range, only where enough earlier sales existed.
  const est = useMemo(() => {
    const steps = 60;
    const out: { at: number; v: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = from + ((now - from) * i) / steps;
      const e = estimateAt(sales, t).estimate;
      if (e !== null) out.push({ at: t, v: e });
    }
    return out;
  }, [sales, from, now]);

  const H = 220;
  const pad = { l: 48, r: 12, t: 12, b: 26 };
  const iw = w - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = Math.max(1, ...inRange.map((s) => s.price), ...est.map((e) => e.v));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  const x = (t: number) => pad.l + ((t - from) / Math.max(1, now - from)) * iw;
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const span = now - from;
  const xTicks = [0, 1 / 3, 2 / 3, 1].map((f) => from + span * f);

  // Lines break where there was no estimate (a gap longer than ~2 samples), never interpolated across.
  const segments: { at: number; v: number }[][] = [];
  for (const p of est) {
    const last = segments[segments.length - 1];
    if (last && p.at - last[last.length - 1].at <= ((now - from) / 60) * 1.5) last.push(p);
    else segments.push([p]);
  }

  const hoverT = hover;
  const nearestSale = hoverT === null || !inRange.length ? null : inRange.reduce((a, b) => (Math.abs(b.at - hoverT) < Math.abs(a.at - hoverT) ? b : a));
  const saleNear = nearestSale && Math.abs(x(nearestSale.at) - x(hoverT!)) < 14 ? nearestSale : null;
  const hoverEst = hoverT === null ? null : estimateAt(sales, hoverT).estimate;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * w;
    if (px < pad.l || px > w - pad.r) return setHover(null);
    let t = from + ((px - pad.l) / iw) * span;
    // Snap to a sale when the pointer is close to one.
    const s = inRange.find((p) => Math.abs(x(p.at) - px) < 10);
    if (s) t = s.at;
    setHover(t);
  }
  function onKey(e: React.KeyboardEvent) {
    if (!inRange.length) return;
    const i = hover === null ? -1 : inRange.findIndex((s) => s.at >= hover);
    if (e.key === 'ArrowRight') setHover(inRange[Math.min(inRange.length - 1, i + (hover !== null && inRange[i]?.at === hover ? 1 : 0))].at);
    else if (e.key === 'ArrowLeft') setHover(inRange[Math.max(0, (i < 0 ? inRange.length : i) - 1)].at);
    else return;
    e.preventDefault();
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line/70 p-0.5" role="group" aria-label="Time range">
          {RANGES.map((x) => (
            <button key={x.k} onClick={() => setRange(x.k)} aria-pressed={range === x.k} className={cn('rounded-md px-2.5 py-1 text-xs font-semibold', range === x.k ? 'bg-white/10 text-white' : 'text-muted hover:text-white')}>
              {x.k}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3 text-xs text-soft">
          <span className="flex items-center gap-1.5">
            <svg width="10" height="10" aria-hidden>
              <circle cx="5" cy="5" r="4" fill={SALE} />
            </svg>
            Sale
          </span>
          <span className="flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden>
              <line x1="0" y1="2" x2="16" y2="2" stroke={EST} strokeWidth="2" strokeLinecap="round" />
            </svg>
            Market estimate
          </span>
          <button onClick={() => setTable((t) => !t)} className="flex items-center gap-1 text-muted hover:text-white" aria-pressed={table}>
            <Table2 className="h-3.5 w-3.5" /> {table ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>

      <div ref={box} className="relative mt-3">
        {!inRange.length && !est.length ? (
          <div className="grid h-[220px] place-items-center rounded-xl border border-dashed border-line/70 text-center text-sm text-muted">
            <p>
              {sales.length ? `No completed sales in the last ${range}.` : 'Insufficient market data: no completed sales yet.'}
              <br />
              <span className="text-xs">Charts only show real sales. Nothing is estimated from rarity or asking prices.</span>
            </p>
          </div>
        ) : table ? (
          <div className="max-h-[220px] overflow-auto rounded-xl border border-line/70">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-left text-[11px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 text-right font-medium">Sale price</th>
                  <th className="px-3 py-2 text-right font-medium">Estimate then</th>
                </tr>
              </thead>
              <tbody>
                {[...inRange].reverse().map((s, i) => (
                  <tr key={i} className="border-t border-line/60">
                    <td className="px-3 py-1.5 text-muted">{new Date(s.at).toLocaleString()}</td>
                    <td className="px-3 py-1.5 text-right"><Coins value={s.price} /></td>
                    <td className="px-3 py-1.5 text-right text-muted">{estimateAt(sales, s.at).estimate?.toLocaleString() ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <svg
              viewBox={`0 0 ${w} ${H}`}
              width="100%"
              height={H}
              role="img"
              aria-label={`Price history, ${inRange.length} sales in the last ${range}. Use the arrow keys to step through sales.`}
              tabIndex={0}
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
              onKeyDown={onKey}
              onBlur={() => setHover(null)}
              className="touch-none outline-none focus-visible:ring-2 focus-visible:ring-sky/50 rounded-lg"
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
                  <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tabular-nums">
                    {fmtAxis(t)}
                  </text>
                </g>
              ))}
              {xTicks.map((t, i) => (
                <text key={i} x={x(t)} y={H - 8} textAnchor={i === 0 ? 'start' : i === 3 ? 'end' : 'middle'} className="fill-muted text-[10px]">
                  {fmtDate(t, span)}
                </text>
              ))}
              {segments.map((seg, i) =>
                seg.length > 1 ? (
                  <polyline key={i} points={seg.map((p) => `${x(p.at)},${y(p.v)}`).join(' ')} fill="none" stroke={EST} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                ) : (
                  <circle key={i} cx={x(seg[0].at)} cy={y(seg[0].v)} r={2} fill={EST} />
                ),
              )}
              {hoverT !== null && <line x1={x(hoverT)} x2={x(hoverT)} y1={pad.t} y2={pad.t + ih} stroke="#8b98a5" strokeWidth={1} />}
              {inRange.map((s, i) => (
                <circle key={i} cx={x(s.at)} cy={y(s.price)} r={saleNear === s ? 6 : 4} fill={SALE} stroke={SURFACE} strokeWidth={2} />
              ))}
            </svg>
            {hoverT !== null && (
              <div
                className="pointer-events-none absolute top-2 z-10 min-w-[150px] rounded-lg border border-line bg-ink/95 px-3 py-2 text-xs shadow-xl"
                style={{ left: Math.min(Math.max(8, (x(hoverT) / w) * (box.current?.clientWidth ?? w) + 12), (box.current?.clientWidth ?? w) - 170) }}
              >
                <p className="text-muted">{new Date(hoverT).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
                {saleNear && (
                  <p className="mt-1 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-muted">
                      <span className="inline-block h-0.5 w-3 rounded" style={{ background: SALE }} /> Sale
                    </span>
                    <strong className="tabular-nums text-white">{saleNear.price.toLocaleString()}</strong>
                  </p>
                )}
                <p className="mt-1 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-muted">
                    <span className="inline-block h-0.5 w-3 rounded" style={{ background: EST }} /> Estimate
                  </span>
                  <strong className="tabular-nums text-white">{hoverEst?.toLocaleString() ?? 'not enough data'}</strong>
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
