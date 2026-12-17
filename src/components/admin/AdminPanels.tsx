'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Eye, EyeOff, Plus, RotateCcw, Save, Search, ShieldOff, Trash2 } from 'lucide-react';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage } from '@/components/items';
import { Button, Card, Coins, EmptyState, ErrorBox, Input, Modal, RarityBadge, SectionTitle, Select, Skeleton, Textarea, Toggle, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { CATEGORIES, formatOdds } from '@/lib/catalog';
import { RARITIES, RARITY_META, type Rarity } from '@/lib/rarity';
import { FeeSettingsCard, FlagQueueCard, MarketOverviewCard } from './AdminMarket';
import { EDITIONS, EDITION_LABEL, CAPPED, type Edition } from '@/lib/editions';

const TOTAL = 1_000_000;

function useAdmin<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!url) return;
    setError(null);
    api<T>(url)
      .then(setData)
      .catch((e) => setError(errMsg(e)));
  }, [url]);
  useEffect(load, [load]);
  return { data, error, load, setData };
}

function Loading() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-24" />
      ))}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'warn' | 'danger' }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-muted">{label}</p>
      <p className={cn('mt-1 text-2xl font-bold', tone === 'warn' && 'text-warn', tone === 'danger' && 'text-danger')}>{value}</p>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------
interface Overview {
  users: number;
  active24h: number;
  active7d: number;
  openings: number;
  openings24h: number;
  openReports: number;
  activeListings: number;
  completedTrades: number;
  disputedTrades: number;
  coinsInCirculation: number;
  questClaims24h: number;
  popularPacks: { id: string; name: string; opens: number; published: boolean }[];
  errors: { id: string; message: string; path: string | null; at: number }[];
  flags: { p2pTransfers: boolean };
}
export function OverviewPanel() {
  const { data: d, error, load } = useAdmin<Overview>('/api/admin/overview');
  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!d) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active accounts" value={d.users.toLocaleString()} />
        <Stat label="Active 24h / 7d" value={`${d.active24h.toLocaleString()} / ${d.active7d.toLocaleString()}`} />
        <Stat label="Pack openings (24h)" value={`${d.openings.toLocaleString()} (${d.openings24h.toLocaleString()})`} />
        <Stat label="Coins in circulation" value={<Coins value={d.coinsInCirculation} />} />
        <Stat label="Open reports" value={d.openReports} tone={d.openReports ? 'warn' : undefined} />
        <Stat label="Active listings" value={d.activeListings.toLocaleString()} />
        <Stat label="Trades completed / disputed" value={`${d.completedTrades} / ${d.disputedTrades}`} tone={d.disputedTrades ? 'warn' : undefined} />
        <Stat label="Quest claims (24h)" value={d.questClaims24h.toLocaleString()} />
      </div>
      <Card className="flex items-center gap-3 p-4 text-sm">
        {d.flags.p2pTransfers ? <AlertTriangle className="h-5 w-5 text-warn" /> : <ShieldOff className="h-5 w-5 text-sky" />}
        <div>
          <p className="font-semibold">Player-to-player transfers: {d.flags.p2pTransfers ? 'ENABLED' : 'disabled'}</p>
          <p className="text-muted">Controlled only by the SLID_ENABLE_P2P_TRANSFERS server environment variable. It cannot be changed from this dashboard.</p>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Packs by opens" />
          <div className="mt-3 space-y-2">
            {d.popularPacks.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span>
                  {p.name} {!p.published && <span className="ml-1 rounded bg-line px-1.5 text-[10px] uppercase text-muted">hidden</span>}
                </span>
                <span className="text-muted">{p.opens.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-4">
          <SectionTitle title="Recent server errors" />
          {d.errors.length ? (
            <div className="mt-3 space-y-2 text-sm">
              {d.errors.map((e) => (
                <div key={e.id} className="rounded-lg bg-ink/60 p-2">
                  <p className="line-clamp-2 font-mono text-xs text-danger">{e.message}</p>
                  <p className="text-[11px] text-muted">
                    {e.path ?? '—'} · {timeAgo(e.at)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">No errors logged.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------------------------
interface AdminUserRow {
  uid: string;
  username: string;
  slidId: string;
  status: string;
  coins: number;
  marketRestricted: boolean;
  createdAt: number;
}
type Rec = Record<string, unknown> & { id: string; at: number | null };
interface UserDetail {
  user: { uid: string; status: string; coins: number; marketRestricted: boolean; createdAt: number; email: string | null };
  profile: { username: string; slidId: string; level: number } | null;
  inventory: { id: string; name: string; image: string; rarity: Rarity; lock: unknown }[];
  ledger: Rec[];
  openings: Rec[];
  security: Rec[];
  reportsAgainst: Rec[];
  reportsBy: Rec[];
}
export function UsersPanel() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [action, setAction] = useState<null | 'suspend' | 'reinstate' | 'restrict_market' | 'unrestrict_market'>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    try {
      setRows((await api<{ users: AdminUserRow[] }>(`/api/admin/users?q=${encodeURIComponent(q.trim())}`)).users);
    } catch (err) {
      toast.error('Search failed', errMsg(err));
    }
  }
  const open = useCallback(
    (uid: string) => {
      setSel(uid);
      setDetail(null);
      api<UserDetail>(`/api/admin/users/${uid}`)
        .then(setDetail)
        .catch((e) => toast.error('Could not load user', errMsg(e)));
    },
    [toast],
  );
  async function apply() {
    if (!sel || !action) return;
    setBusy(true);
    try {
      await api(`/api/admin/users/${sel}`, { method: 'POST', body: { action, reason: reason.trim() } });
      toast.success('Done', 'Logged to the audit trail.');
      setAction(null);
      setReason('');
      open(sel);
      void search();
    } catch (e) {
      toast.error('Action failed', errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <div className="space-y-3">
        <form onSubmit={search}>
          <Input icon={<Search className="h-4 w-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Username, SLID ID or uid" />
        </form>
        {rows === null ? (
          <p className="text-sm text-muted">Search for a player to review their account.</p>
        ) : !rows.length ? (
          <p className="text-sm text-muted">No matches.</p>
        ) : (
          <Card className="divide-y divide-line/70">
            {rows.map((u) => (
              <button key={u.uid} onClick={() => open(u.uid)} className={cn('flex w-full items-center justify-between p-3 text-left text-sm hover:bg-white/[0.03]', sel === u.uid && 'bg-white/[0.05]')}>
                <span>
                  <span className="font-medium">{u.username}</span>
                  <span className="block text-xs text-muted">{u.slidId}</span>
                </span>
                <span className="text-right text-xs">
                  <span className={cn('font-semibold uppercase', u.status === 'active' ? 'text-lime' : 'text-danger')}>{u.status}</span>
                  {u.marketRestricted && <span className="block text-warn">market restricted</span>}
                </span>
              </button>
            ))}
          </Card>
        )}
      </div>
      <div>
        {!sel ? (
          <EmptyState icon={<Search className="h-8 w-8" />} title="No player selected" />
        ) : !detail ? (
          <Skeleton className="h-96" />
        ) : (
          <div className="space-y-4">
            <Card className="flex flex-wrap items-center gap-4 p-4">
              <div className="flex-1">
                <p className="text-lg font-bold">{detail.profile?.username ?? '—'}</p>
                <p className="text-xs text-muted">
                  {detail.profile?.slidId} · uid {detail.user.uid} · email {detail.user.email ?? '—'} · joined {new Date(detail.user.createdAt).toLocaleDateString()}
                </p>
                <p className="mt-1 text-sm">
                  Status <b className={detail.user.status === 'active' ? 'text-lime' : 'text-danger'}>{detail.user.status}</b> · Balance <Coins value={detail.user.coins} className="inline-flex" /> · Market{' '}
                  {detail.user.marketRestricted ? <b className="text-warn">restricted</b> : 'ok'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.user.status === 'active' ? (
                  <Button variant="danger" size="sm" onClick={() => setAction('suspend')}>
                    <Ban className="h-4 w-4" /> Suspend
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setAction('reinstate')}>
                    <RotateCcw className="h-4 w-4" /> Reinstate
                  </Button>
                )}
                <Button size="sm" onClick={() => setAction(detail.user.marketRestricted ? 'unrestrict_market' : 'restrict_market')}>
                  {detail.user.marketRestricted ? 'Lift market restriction' : 'Restrict market'}
                </Button>
                {detail.profile && (
                  <Link href={`/u/${detail.profile.username}`}>
                    <Button size="sm" variant="ghost">
                      Profile
                    </Button>
                  </Link>
                )}
              </div>
            </Card>
            <div className="grid gap-4 xl:grid-cols-2">
              <RecordList title="Coin ledger" rows={detail.ledger} render={(r) => `${Number(r.delta) > 0 ? '+' : ''}${r.delta} · ${r.reason} → ${r.balance ?? '—'}`} />
              <RecordList title="Openings" rows={detail.openings} render={(r) => `${r.packName ?? r.packId} → ${r.itemName ?? r.itemId} (${r.rarity})`} />
              <RecordList title="Security events" rows={detail.security} render={(r) => `${r.type}${r.detail ? ` · ${r.detail}` : ''}`} />
              <RecordList title="Reports against" rows={detail.reportsAgainst} render={(r) => `${r.reason} · ${r.targetType} · ${r.status}`} />
              <RecordList title="Reports filed" rows={detail.reportsBy} render={(r) => `${r.reason} · ${r.targetType} · ${r.status}`} />
              <Card className="p-4">
                <SectionTitle title={`Inventory (${detail.inventory.length})`} />
                <div className="mt-3 grid max-h-72 grid-cols-5 gap-2 overflow-y-auto">
                  {detail.inventory.map((i) => (
                    <div key={i.id} className="rarity-frame rounded-lg border border-line p-1" data-rarity={i.rarity} title={i.name}>
                      <ItemImage src={i.image} alt={i.name} rarity={i.rarity} className="aspect-square w-full" />
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        )}
      </div>
      <Modal open={!!action} onClose={() => setAction(null)} title={action ? action.replace('_', ' ') : ''}>
        <p className="mb-2 text-sm text-muted">A reason is required and stored in the audit log.{action === 'suspend' && ' Suspension signs the player out everywhere and pauses their listings.'}</p>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" />
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setAction(null)}>Cancel</Button>
          <Button variant={action === 'suspend' ? 'danger' : 'primary'} disabled={reason.trim().length < 3} loading={busy} onClick={apply}>
            Confirm
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function RecordList({ title, rows, render }: { title: string; rows: Rec[]; render: (r: Rec) => string }) {
  return (
    <Card className="p-4">
      <SectionTitle title={title} />
      {rows.length ? (
        <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto text-xs">
          {rows.map((r) => (
            <li key={r.id} className="flex justify-between gap-3">
              <span className="line-clamp-1 text-soft">{render(r)}</span>
              <span className="shrink-0 text-muted">{r.at ? timeAgo(r.at) : ''}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-muted">None.</p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------------------
interface Report {
  id: string;
  reporterUid: string;
  targetType: string;
  targetId: string;
  targetUid?: string;
  reason: string;
  details?: string;
  snapshot?: { text?: string; username?: string; conversationId?: string; image?: string } | null;
  priority?: string;
  status: string;
  at: number;
  note?: string;
}
function reportLink(r: Report) {
  switch (r.targetType) {
    case 'listing':
      return `/market/listing/${r.targetId}`;
    case 'post':
      return `/community?post=${r.targetId}`;
    case 'trade':
      return null;
    case 'user':
      return r.snapshot?.username ? `/u/${r.snapshot.username}` : null;
    default:
      return null;
  }
}
export function ReportsPanel() {
  const toast = useToast();
  const [status, setStatus] = useState<'open' | 'actioned' | 'dismissed'>('open');
  const { data, error, load } = useAdmin<{ reports: Report[] }>(`/api/admin/reports?status=${status}`);
  const [sel, setSel] = useState<Report | null>(null);
  const [note, setNote] = useState('');
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  async function resolve(resolution: 'actioned' | 'dismissed') {
    if (!sel) return;
    setBusy(true);
    try {
      await api(`/api/admin/reports/${sel.id}`, { method: 'POST', body: { resolution, note: note.trim(), removeContent: resolution === 'actioned' && remove } });
      toast.success(`Report ${resolution}`);
      setSel(null);
      setNote('');
      setRemove(false);
      load();
    } catch (e) {
      toast.error('Could not resolve', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const removable = sel && ['listing', 'post', 'comment', 'message'].includes(sel.targetType);
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(['open', 'actioned', 'dismissed'] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={cn('rounded-lg px-3 py-1.5 text-sm font-medium capitalize', status === s ? 'bg-lime text-ink' : 'bg-card-2 text-soft')}>
            {s}
          </button>
        ))}
      </div>
      {error ? (
        <ErrorBox message={error} onRetry={load} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : !data.reports.length ? (
        <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title={`No ${status} reports`} />
      ) : (
        <Card className="divide-y divide-line/70">
          {data.reports.map((r) => (
            <button key={r.id} onClick={() => setSel(r)} className="flex w-full items-start gap-3 p-3 text-left text-sm hover:bg-white/[0.03]">
              <span className={cn('mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase', r.priority === 'high' ? 'bg-danger/20 text-danger' : 'bg-line text-muted')}>{r.priority ?? 'normal'}</span>
              <span className="flex-1">
                <span className="font-medium">{r.reason.replace(/_/g, ' ')}</span> <span className="text-muted">· {r.targetType}</span>
                {(r.details || r.snapshot?.text) && <span className="mt-0.5 line-clamp-1 block text-xs text-muted">{r.details || r.snapshot?.text}</span>}
              </span>
              <span className="text-xs text-muted">{timeAgo(r.at)}</span>
            </button>
          ))}
        </Card>
      )}
      <Modal open={!!sel} onClose={() => setSel(null)} title="Report" wide>
        {sel && (
          <div className="space-y-3 text-sm">
            <p>
              <b>{sel.reason.replace(/_/g, ' ')}</b> on {sel.targetType} <code className="text-xs text-muted">{sel.targetId}</code>
            </p>
            {sel.details && <p className="rounded-lg bg-ink/60 p-3 text-soft">{sel.details}</p>}
            {sel.snapshot?.text && (
              <div className="rounded-lg border border-line p-3">
                <p className="text-xs text-muted">Snapshot of reported content</p>
                <p className="mt-1 whitespace-pre-wrap">{sel.snapshot.text}</p>
              </div>
            )}
            {reportLink(sel) && (
              <Link href={reportLink(sel)!} className="text-sky hover:underline" target="_blank">
                Open reported content
              </Link>
            )}
            {sel.status === 'open' ? (
              <>
                <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Moderator note (stored in the audit log)" />
                {removable && <Toggle checked={remove} onChange={setRemove} label="Remove the reported content" description="Hides it for everyone. Logged." />}
                <div className="flex justify-end gap-2">
                  <Button loading={busy} onClick={() => resolve('dismissed')}>
                    Dismiss
                  </Button>
                  <Button variant="primary" loading={busy} onClick={() => resolve('actioned')}>
                    Action
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-muted">
                {sel.status}
                {sel.note ? ` — ${sel.note}` : ''}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Packs & odds
// ---------------------------------------------------------------------------------------------
interface EditItem {
  id: string;
  name: string;
  variant: string | null;
  rarity: Rarity;
  units: number;
  image: string;
  category: string;
  description: string;
  edition?: Edition;
  maxSupply?: number | null;
}
interface AdminPack {
  id: string;
  name: string;
  description: string;
  cost: number;
  art: string;
  theme: string;
  category: string;
  collection: string;
  tags: string[];
  published: boolean;
  version: number;
  opens: number;
  oddsHash: string;
  items: EditItem[];
}
const blankPack = (): AdminPack => ({
  id: '',
  name: '',
  description: '',
  cost: 100,
  art: '',
  theme: '#4C9BFF',
  category: CATEGORIES[0],
  collection: '',
  tags: [],
  published: false,
  version: 0,
  opens: 0,
  oddsHash: '',
  items: [],
});
interface SyncResult {
  applied: boolean;
  summary: string;
  changes: { packId: string; name: string; action: 'create' | 'update' | 'unchanged' | 'review'; fields: string[]; version: number; newVersion: boolean; note?: string }[];
}

/** Compares live packs with the packs built into the code and applies the difference on request. */
function CatalogSync({ onApplied }: { onApplied: () => void }) {
  const toast = useToast();
  const [r, setR] = useState<SyncResult | null>(null);
  const [busy, setBusy] = useState<false | 'check' | 'apply'>(false);
  async function run(apply: boolean) {
    setBusy(apply ? 'apply' : 'check');
    try {
      const res = await api<SyncResult>('/api/admin/catalog-sync', { method: 'POST', body: { apply } });
      setR(res);
      if (apply) {
        toast.success('Packs synced', 'The live packs now match the code.');
        onApplied();
      }
    } catch (e) {
      toast.error('Sync failed', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const pending = r?.changes.some((c) => c.action === 'create' || c.action === 'update' || (c.action === 'review' && c.fields.length)) ?? false;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">Sync with code</p>
          <p className="text-sm text-muted">Adds packs that exist in the code but not in the database, and applies pack updates. Odds changes get a new version.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => run(false)} loading={busy === 'check'} disabled={!!busy}>
            Check
          </Button>
          {r && !r.applied && pending && (
            <Button variant="primary" size="sm" onClick={() => run(true)} loading={busy === 'apply'} disabled={!!busy}>
              Apply changes
            </Button>
          )}
        </div>
      </div>
      {r && (
        <ul className="mt-3 space-y-1 text-sm">
          {r.changes.map((c) => (
            <li key={c.packId} className="flex flex-wrap items-baseline gap-2">
              <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-bold uppercase', c.action === 'create' ? 'bg-lime/15 text-lime' : c.action === 'update' ? 'bg-sky/15 text-sky' : c.action === 'review' ? 'bg-warn/15 text-warn' : 'bg-white/5 text-muted')}>
                {c.action === 'create' ? (r.applied ? 'added' : 'add') : c.action === 'update' ? (r.applied ? 'updated' : 'update') : c.action === 'review' ? 'review' : 'ok'}
              </span>
              <span className="font-medium">{c.name}</span>
              <span className="text-muted">
                {c.action === 'unchanged' ? `up to date · v${c.version}` : c.note ?? `${c.fields.join(', ')}${c.newVersion ? ` · odds version v${c.version}` : ''}`}
              </span>
            </li>
          ))}
          {!r.applied && !pending && <li className="text-muted">Everything already matches.</li>}
        </ul>
      )}
    </Card>
  );
}

export function PacksPanel() {
  const toast = useToast();
  const { data, error, load } = useAdmin<{ packs: AdminPack[] }>('/api/admin/packs');
  const [edit, setEdit] = useState<AdminPack | null>(null);
  const [busy, setBusy] = useState(false);
  const total = useMemo(() => edit?.items.reduce((a, i) => a + (Number.isInteger(i.units) ? i.units : 0), 0) ?? 0, [edit]);
  const setItem = (idx: number, patch: Partial<EditItem>) => setEdit((p) => p && { ...p, items: p.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) });

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      const r = await api<{ version: number; versionChange: boolean }>('/api/admin/packs', {
        method: 'POST',
        body: { ...edit, items: edit.items.map((i) => ({ ...i, variant: i.variant || null })) },
      });
      toast.success('Pack saved', r.versionChange ? `Odds or cost changed — published as version ${r.version}. Past openings keep their original version.` : 'No odds change; version unchanged.');
      setEdit(null);
      load();
    } catch (e) {
      toast.error('Save failed', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function publish(p: AdminPack) {
    try {
      await api(`/api/admin/packs/${p.id}/publish`, { method: 'POST', body: { published: !p.published } });
      load();
    } catch (e) {
      toast.error('Failed', errMsg(e));
    }
  }

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!data) return <Loading />;
  if (edit)
    return (
      <div className="space-y-4">
        <Card className="grid gap-3 p-4 md:grid-cols-3">
          <Field label="Pack id">
            <Input value={edit.id} disabled={edit.version > 0} onChange={(e) => setEdit({ ...edit, id: e.target.value.toLowerCase() })} placeholder="ps5-pro" />
          </Field>
          <Field label="Name">
            <Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          </Field>
          <Field label="Cost (Slid Coins)">
            <Input inputMode="numeric" value={String(edit.cost)} onChange={(e) => setEdit({ ...edit, cost: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
          </Field>
          <Field label="Art URL">
            <Input value={edit.art} onChange={(e) => setEdit({ ...edit, art: e.target.value })} />
          </Field>
          <Field label="Theme color">
            <Input value={edit.theme} onChange={(e) => setEdit({ ...edit, theme: e.target.value })} />
          </Field>
          <Field label="Category">
            <Select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Description" className="md:col-span-2">
            <Input value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          </Field>
          <Field label="Tags">
            <div className="flex flex-wrap gap-1.5">
              {['featured', 'new', 'popular', 'limited'].map((t) => (
                <button
                  key={t}
                  onClick={() => setEdit({ ...edit, tags: edit.tags.includes(t) ? edit.tags.filter((x) => x !== t) : [...edit.tags, t] })}
                  className={cn('rounded-md px-2 py-1 text-xs', edit.tags.includes(t) ? 'bg-lime text-ink' : 'bg-card-2 text-soft')}
                >
                  {t}
                </button>
              ))}
            </div>
          </Field>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr className="border-b border-line">
                <th className="p-2">Image</th>
                <th className="p-2">Item id</th>
                <th className="p-2">Name</th>
                <th className="p-2">Variant</th>
                <th className="p-2">Rarity</th>
                <th className="p-2">Category</th>
                <th className="p-2">Units (1,000,000 = 100%)</th>
                <th className="p-2">Odds</th>
                <th className="p-2">Edition / max supply</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {edit.items.map((it, idx) => (
                <tr key={idx} className="border-b border-line/50 align-top">
                  <td className="p-2">
                    <ItemImage src={it.image} alt={it.name} rarity={it.rarity} className="h-10 w-10" />
                    <Input className="mt-1 w-28 text-xs" value={it.image} onChange={(e) => setItem(idx, { image: e.target.value })} />
                  </td>
                  <td className="p-2">
                    <Input className="w-28" value={it.id} onChange={(e) => setItem(idx, { id: e.target.value.toLowerCase() })} />
                  </td>
                  <td className="p-2">
                    <Input value={it.name} onChange={(e) => setItem(idx, { name: e.target.value })} />
                  </td>
                  <td className="p-2">
                    <Input className="w-24" value={it.variant ?? ''} onChange={(e) => setItem(idx, { variant: e.target.value || null })} />
                  </td>
                  <td className="p-2">
                    <Select value={it.rarity} onChange={(e) => setItem(idx, { rarity: e.target.value as Rarity })}>
                      {RARITIES.map((r) => (
                        <option key={r} value={r}>
                          {RARITY_META[r].label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="p-2">
                    <Select value={it.category} onChange={(e) => setItem(idx, { category: e.target.value })}>
                      {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="p-2">
                    <Input className="w-32" inputMode="numeric" value={String(it.units)} onChange={(e) => setItem(idx, { units: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
                  </td>
                  <td className="p-2 font-mono text-xs">{formatOdds(it.units)}</td>
                  <td className="p-2">
                    <Select value={it.edition ?? 'standard'} onChange={(e) => setItem(idx, { edition: e.target.value as Edition })} aria-label="Edition">
                      {EDITIONS.map((x) => (
                        <option key={x} value={x}>
                          {EDITION_LABEL[x]}
                        </option>
                      ))}
                    </Select>
                    <Input
                      className="mt-1 w-28 text-xs"
                      inputMode="numeric"
                      placeholder={CAPPED.includes(it.edition ?? 'standard') ? 'required' : 'no cap'}
                      value={it.maxSupply ? String(it.maxSupply) : ''}
                      onChange={(e) => setItem(idx, { maxSupply: Number(e.target.value.replace(/\D/g, '')) || null })}
                      aria-label="Max supply"
                    />
                  </td>
                  <td className="p-2">
                    <button onClick={() => setEdit({ ...edit, items: edit.items.filter((_, i) => i !== idx) })} className="text-muted hover:text-danger" aria-label="Remove item">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-3 p-3">
            <Button size="sm" onClick={() => setEdit({ ...edit, items: [...edit.items, { id: '', name: '', variant: null, rarity: 'common', units: 0, image: '', category: edit.category, description: '' }] })}>
              <Plus className="h-4 w-4" /> Add item
            </Button>
            <p className={cn('text-sm font-semibold', total === TOTAL ? 'text-lime' : 'text-danger')}>
              Total {total.toLocaleString()} / {TOTAL.toLocaleString()} units ({formatOdds(total)}){total !== TOTAL && ` — ${total > TOTAL ? 'over' : 'under'} by ${Math.abs(TOTAL - total).toLocaleString()}`}
            </p>
          </div>
        </Card>
        <Card className="space-y-3 p-4 text-sm">
          <Toggle checked={edit.published} onChange={(v) => setEdit({ ...edit, published: v })} label="Published" description="Visible and openable by players." />
          <p className="text-muted">Changing odds, cost or rarities creates a new pack version. Published odds update immediately; past openings keep the version and odds hash they were rolled with. No hidden adjustments are possible — the server rolls exactly these units.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setEdit(null)}>Cancel</Button>
            <Button variant="primary" disabled={total !== TOTAL || !edit.id || !edit.name} loading={busy} onClick={save}>
              <Save className="h-4 w-4" /> Save pack
            </Button>
          </div>
        </Card>
      </div>
    );
  return (
    <div className="space-y-3">
      <CatalogSync onApplied={load} />
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setEdit(blankPack())}>
          <Plus className="h-4 w-4" /> New pack
        </Button>
      </div>
      {data.packs.map((p) => {
        const sum = p.items.reduce((a, i) => a + i.units, 0);
        return (
          <Card key={p.id} className="flex flex-wrap items-center gap-4 p-4">
            {p.art && <img src={p.art} alt="" className="h-16 w-12 rounded object-contain" />}
            <div className="flex-1">
              <p className="font-semibold">
                {p.name} <span className="text-xs font-normal text-muted">v{p.version}</span>
              </p>
              <p className="text-xs text-muted">
                {p.items.length} items · <Coins value={p.cost} className="inline-flex" /> · {p.opens.toLocaleString()} opens · odds {sum === TOTAL ? <span className="text-lime">100%</span> : <span className="text-danger">{formatOdds(sum)}</span>} · hash{' '}
                <code>{p.oddsHash?.slice(0, 10)}</code>
              </p>
            </div>
            <Button size="sm" onClick={() => publish(p)}>
              {p.published ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />} {p.published ? 'Published' : 'Hidden'}
            </Button>
            <Button size="sm" onClick={() => setEdit(JSON.parse(JSON.stringify(p)))}>
              Edit odds
            </Button>
          </Card>
        );
      })}
    </div>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('block space-y-1', className)}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

// ---------------------------------------------------------------------------------------------
// Quests
// ---------------------------------------------------------------------------------------------
interface QuestDef {
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  description: string;
  event: string;
  target: number;
  active: boolean;
  order: number;
  reward: { coins: number; xp: number; badge?: string; title?: string };
}
export function QuestsPanel() {
  const toast = useToast();
  const { data, error, load } = useAdmin<{ quests: QuestDef[]; events: string[] }>('/api/admin/quests');
  const [edit, setEdit] = useState<QuestDef | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      await api('/api/admin/quests', { method: 'POST', body: edit });
      toast.success('Quest saved');
      setEdit(null);
      load();
    } catch (e) {
      toast.error('Save failed', errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setEdit({ id: '', period: 'daily', title: '', description: '', event: data.events[0], target: 1, active: false, order: 99, reward: { coins: 50, xp: 50 } })}>
          <Plus className="h-4 w-4" /> New quest
        </Button>
      </div>
      <Card className="divide-y divide-line/70">
        {data.quests.map((q) => (
          <button key={q.id} onClick={() => setEdit(JSON.parse(JSON.stringify(q)))} className="flex w-full items-center gap-3 p-3 text-left text-sm hover:bg-white/[0.03]">
            <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold uppercase', q.period === 'daily' ? 'bg-sky/15 text-sky' : 'bg-lime/15 text-lime')}>{q.period}</span>
            <span className="flex-1">
              <span className="font-medium">{q.title}</span>
              <span className="block text-xs text-muted">
                {q.event} × {q.target}
              </span>
            </span>
            <span className="text-xs text-muted">
              {q.reward.coins} coins · {q.reward.xp} XP
            </span>
            <span className={cn('text-xs font-semibold', q.active ? 'text-lime' : 'text-muted')}>{q.active ? 'active' : 'off'}</span>
          </button>
        ))}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Quest">
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Id">
              <Input value={edit.id} onChange={(e) => setEdit({ ...edit, id: e.target.value.toLowerCase() })} />
            </Field>
            <Field label="Period">
              <Select value={edit.period} onChange={(e) => setEdit({ ...edit, period: e.target.value as QuestDef['period'] })}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </Select>
            </Field>
            <Field label="Title" className="sm:col-span-2">
              <Input value={edit.title} maxLength={40} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Input value={edit.description} maxLength={140} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            </Field>
            <Field label="Event">
              <Select value={edit.event} onChange={(e) => setEdit({ ...edit, event: e.target.value })}>
                {data.events.map((ev) => (
                  <option key={ev}>{ev}</option>
                ))}
              </Select>
            </Field>
            <Field label="Target">
              <Input inputMode="numeric" value={String(edit.target)} onChange={(e) => setEdit({ ...edit, target: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
            </Field>
            <Field label="Coin reward">
              <Input inputMode="numeric" value={String(edit.reward.coins)} onChange={(e) => setEdit({ ...edit, reward: { ...edit.reward, coins: Number(e.target.value.replace(/\D/g, '')) || 0 } })} />
            </Field>
            <Field label="XP reward">
              <Input inputMode="numeric" value={String(edit.reward.xp)} onChange={(e) => setEdit({ ...edit, reward: { ...edit.reward, xp: Number(e.target.value.replace(/\D/g, '')) || 0 } })} />
            </Field>
            <div className="sm:col-span-2">
              <Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Active" />
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button onClick={() => setEdit(null)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={save}>
                Save
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Economy
// ---------------------------------------------------------------------------------------------
interface Economy {
  inCirculation: number;
  averageBalance: number;
  sample: number;
  created: number;
  sunk: number;
  transferred: number;
  byReason: { reason: string; created: number; destroyed: number; count: number }[];
  distribution: { range: string; users: number }[];
  watch?: {
    threshold: number;
    large: { id: string; uid: string; username: string; delta: number; reason: string; at: number }[];
    topPlayerEarners: { uid: string; username: string; fromPlayers: number; earned: number; entries: number; share: number }[];
  };
  rewardConfig: { startCoins: number; quests: number };
}
export function EconomyPanel() {
  const { data: d, error, load } = useAdmin<Economy>('/api/admin/economy');
  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!d) return <Loading />;
  const maxUsers = Math.max(1, ...d.distribution.map((x) => x.users));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="In circulation" value={<Coins value={d.inCirculation} />} />
        <Stat label="Average balance" value={<Coins value={d.averageBalance} />} />
        <Stat label={`Created (last ${d.sample} entries)`} value={<Coins value={d.created} />} />
        <Stat label="Sunk (packs + fees)" value={<Coins value={d.sunk} />} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Balance distribution" />
          <div className="mt-3 space-y-2">
            {d.distribution.map((b) => (
              <div key={b.range} className="flex items-center gap-3 text-sm">
                <span className="w-28 shrink-0 text-muted">{b.range}</span>
                <div className="h-3 flex-1 rounded bg-ink">
                  <div className="h-3 rounded bg-sky" style={{ width: `${(b.users / maxUsers) * 100}%` }} />
                </div>
                <span className="w-12 text-right tabular-nums">{b.users}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-4">
          <SectionTitle title="Flows by reason" sub={`Starting balance ${d.rewardConfig.startCoins} · ${d.rewardConfig.quests} active quests`} />
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-1">Reason</th>
                <th className="pb-1 text-right">In</th>
                <th className="pb-1 text-right">Out</th>
                <th className="pb-1 text-right">Entries</th>
              </tr>
            </thead>
            <tbody>
              {d.byReason.map((r) => (
                <tr key={r.reason} className="border-t border-line/50">
                  <td className="py-1">{r.reason}</td>
                  <td className="py-1 text-right text-lime tabular-nums">{r.created.toLocaleString()}</td>
                  <td className="py-1 text-right text-danger tabular-nums">{r.destroyed.toLocaleString()}</td>
                  <td className="py-1 text-right text-muted tabular-nums">{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      {d.watch && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <SectionTitle title="Large movements" sub={`Single ledger entries of ${d.watch.threshold.toLocaleString()}+ coins in the sample`} />
            {d.watch.large.length ? (
              <ul className="mt-3 space-y-1 text-sm">
                {d.watch.large.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 rounded bg-warn/[0.06] px-2 py-1.5">
                    <Link href={`/u/${x.username}`} className="truncate font-medium hover:underline">
                      {x.username}
                    </Link>
                    <span className="truncate text-xs text-muted">{x.reason}</span>
                    <span className={cn('tabular-nums font-semibold', x.delta > 0 ? 'text-lime' : 'text-danger')}>
                      {x.delta > 0 ? '+' : ''}
                      {x.delta.toLocaleString()}
                    </span>
                    <span className="w-16 text-right text-xs text-muted">{timeAgo(x.at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted">Nothing above the threshold.</p>
            )}
          </Card>
          <Card className="p-4">
            <SectionTitle title="Top earners from other players" sub="Coins received from marketplace sales and trades. Review high shares for possible coin pushing between accounts." />
            {d.watch.topPlayerEarners.length ? (
              <table className="mt-3 w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="pb-1">Player</th>
                    <th className="pb-1 text-right">From players</th>
                    <th className="pb-1 text-right">Share of earnings</th>
                  </tr>
                </thead>
                <tbody>
                  {d.watch.topPlayerEarners.map((u) => (
                    <tr key={u.uid} className={cn('border-t border-line/50', u.share >= 80 && u.fromPlayers >= 2000 && 'bg-warn/10')}>
                      <td className="py-1">
                        <Link href={`/u/${u.username}`} className="hover:underline">
                          {u.username}
                        </Link>
                      </td>
                      <td className="py-1 text-right tabular-nums">{u.fromPlayers.toLocaleString()}</td>
                      <td className="py-1 text-right tabular-nums text-muted">{u.share}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt-3 text-sm text-muted">No player-to-player earnings in the sample.</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Market, trades & disputes
// ---------------------------------------------------------------------------------------------
interface MarketAdmin {
  listings: { id: string; item: { name: string; image: string; rarity: Rarity }; price: number; seller: { username: string }; createdAt: number; favorites: number; views: number }[];
  transactions: { id: string; type: string; participants: string[]; item: { name: string } | null; price: number | null; at: number; suspicious: boolean }[];
  disputes: { id: string; from: { username: string }; to: { username: string }; offer: { items: { name: string }[]; coins: number }; request: { items: { name: string }[]; coins: number }; disputedBy: string; updatedAt: number }[];
}
export function MarketPanel() {
  const toast = useToast();
  const { data: d, error, load } = useAdmin<MarketAdmin>('/api/admin/market');
  const [dispute, setDispute] = useState<string | null>(null);
  const [note, setNote] = useState('');
  async function removeListing(id: string) {
    if (!confirm('Remove this listing? The item is unlocked and returned to the seller.')) return;
    try {
      await api('/api/admin/content', { method: 'POST', body: { type: 'listing', id } });
      toast.success('Listing removed');
      load();
    } catch (e) {
      toast.error('Failed', errMsg(e));
    }
  }
  async function resolve() {
    if (!dispute) return;
    try {
      await api(`/api/admin/disputes/${dispute}`, { method: 'POST', body: { note: note.trim() } });
      toast.success('Dispute closed');
      setDispute(null);
      setNote('');
      load();
    } catch (e) {
      toast.error('Failed', errMsg(e));
    }
  }
  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!d) return <Loading />;
  const side = (s: { items: { name: string }[]; coins: number }) => [...s.items.map((i) => i.name), s.coins ? `${s.coins} coins` : ''].filter(Boolean).join(', ') || 'nothing';
  return (
    <div className="space-y-4">
      <MarketOverviewCard />
      <FlagQueueCard />
      <FeeSettingsCard />
      <Card className="p-4">
        <SectionTitle title={`Trade disputes (${d.disputes.length})`} />
        {d.disputes.length ? (
          <div className="mt-3 space-y-2">
            {d.disputes.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-ink/60 p-3 text-sm">
                <span className="flex-1">
                  <b>{t.from.username}</b> gave {side(t.offer)} ⇄ <b>{t.to.username}</b> gave {side(t.request)}
                  <span className="block text-xs text-muted">Disputed {timeAgo(t.updatedAt)}</span>
                </span>
                <Button size="sm" onClick={() => setDispute(t.id)}>
                  Close dispute
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted">No open disputes.</p>
        )}
      </Card>
      <Card className="p-4">
        <SectionTitle title="Recent transactions" sub="Flagged when the same pair has transacted 3+ times in the recent window." />
        <div className="mt-3 space-y-1 text-sm">
          {d.transactions.length ? (
            d.transactions.map((t) => (
              <div key={t.id} className={cn('flex items-center justify-between rounded px-2 py-1', t.suspicious && 'bg-warn/10')}>
                <span>
                  {t.type} · {t.item?.name ?? 'trade'} {t.price ? `· ${t.price.toLocaleString()} coins` : ''}
                  {t.suspicious && <span className="ml-2 text-xs font-semibold text-warn">repeat pair</span>}
                </span>
                <span className="text-xs text-muted">{timeAgo(t.at)}</span>
              </div>
            ))
          ) : (
            <p className="text-muted">No transactions yet.</p>
          )}
        </div>
      </Card>
      <Card className="p-4">
        <SectionTitle title={`Active listings (${d.listings.length})`} />
        <div className="mt-3 space-y-1 text-sm">
          {d.listings.map((l) => (
            <div key={l.id} className="flex items-center gap-3 rounded px-2 py-1 hover:bg-white/[0.03]">
              <ItemImage src={l.item.image} alt={l.item.name} rarity={l.item.rarity} className="h-8 w-8" />
              <Link href={`/market/listing/${l.id}`} className="flex-1 hover:underline">
                {l.item.name}
              </Link>
              <RarityBadge rarity={l.item.rarity} size="xs" />
              <span className="w-28 text-right">
                <Coins value={l.price} className="inline-flex" />
              </span>
              <span className="w-28 truncate text-xs text-muted">{l.seller.username}</span>
              <button onClick={() => removeListing(l.id)} className="text-muted hover:text-danger" aria-label="Remove listing">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>
      <Modal open={!!dispute} onClose={() => setDispute(null)} title="Close dispute">
        <p className="mb-2 text-sm text-muted">Records your decision and returns the trade to completed. Item reversals are not automatic — use user tools if a reversal is warranted.</p>
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Resolution note (required)" />
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setDispute(null)}>Cancel</Button>
          <Button variant="primary" disabled={note.trim().length < 3} onClick={resolve}>
            Close dispute
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------------------------
export function AuditPanel() {
  const { data, error, load } = useAdmin<{ entries: { id: string; adminUid: string; action: string; target: string; details: Record<string, unknown>; at: number }[] }>('/api/admin/audit');
  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!data) return <Loading />;
  if (!data.entries.length) return <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title="No admin actions yet" />;
  return (
    <Card className="divide-y divide-line/70 text-sm">
      {data.entries.map((e) => (
        <div key={e.id} className="grid gap-1 p-3 sm:grid-cols-[180px_1fr_120px]">
          <span className="font-mono text-xs text-lime">{e.action}</span>
          <span className="min-w-0">
            <span className="block truncate">{e.target}</span>
            {Object.keys(e.details ?? {}).length > 0 && <span className="block truncate font-mono text-[11px] text-muted">{JSON.stringify(e.details)}</span>}
            <span className="block text-[11px] text-muted">by {e.adminUid}</span>
          </span>
          <span className="text-xs text-muted sm:text-right">{new Date(e.at).toLocaleString()}</span>
        </div>
      ))}
    </Card>
  );
}
