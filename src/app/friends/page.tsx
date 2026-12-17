'use client';
import { routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Ban, Check, MessageCircle, Search, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useToast } from '@/components/providers/Toasts';
import { Avatar, Button, EmptyState, ErrorBox, Input, PageHeader, Skeleton, Tabs, timeAgo, useDebounced } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import type { MiniProfile } from '@/lib/types';

interface FriendsData {
  friends: (MiniProfile & { since?: number; lastSeen: number | null })[];
  incoming: { profile: MiniProfile; at: number }[];
  outgoing: { profile: MiniProfile; at: number }[];
  suggestions: { profile: MiniProfile; mutual: number }[];
}

export default function FriendsPage() {
  return (
    <RequireAuth>
      <Friends />
    </RequireAuth>
  );
}

function Friends() {
  const toast = useToast();
  const [tab, setTab] = useState<'friends' | 'requests' | 'find' | 'blocked'>('friends');
  const [d, setD] = useState<FriendsData | null>(null);
  const [blocked, setBlocked] = useState<MiniProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 300);
  const [results, setResults] = useState<MiniProfile[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<FriendsData>('/api/friends').then(setD).catch((e) => setError(errMsg(e)));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const t = new URLSearchParams(routeSearch()).get('tab');
    if (t === 'requests' || t === 'find' || t === 'blocked') setTab(t);
  }, []);
  useEffect(() => {
    if (tab === 'blocked')
      api<{ blocked: MiniProfile[] }>('/api/friends?blocked=1')
        .then((r) => setBlocked(r.blocked))
        .catch(() => setBlocked([]));
  }, [tab]);
  useEffect(() => {
    if (dq.trim().length < 2) return setResults(null);
    api<{ users: MiniProfile[] }>(`/api/users/search?q=${encodeURIComponent(dq.trim())}`)
      .then((r) => setResults(r.users))
      .catch(() => setResults([]));
  }, [dq]);

  async function act(action: string, target: string, ok: string) {
    setBusy(action + target);
    try {
      await api('/api/friends', { method: 'POST', body: { action, target } });
      sfx.friend();
      toast.success(ok);
      load();
      if (action === 'unblock') setBlocked((b) => b?.filter((x) => x.uid !== target) ?? null);
    } catch (e) {
      toast.error('Something went wrong', errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const reqCount = d?.incoming.length ?? 0;
  return (
    <div className="mx-auto max-w-[900px] px-4 py-8 md:px-6">
      <PageHeader title="Friends" sub="Add friends by username or SLID ID. Only friends can message you." icon={<Users className="h-5 w-5" />} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'friends', label: 'Friends', count: d?.friends.length },
          { value: 'requests', label: 'Requests', count: reqCount || undefined },
          { value: 'find', label: 'Find players', icon: <Search className="h-3.5 w-3.5" /> },
          { value: 'blocked', label: 'Blocked', icon: <Ban className="h-3.5 w-3.5" /> },
        ]}
      />
      {error && (
        <div className="mt-5">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}
      <div className="mt-5 space-y-2">
        {!d && !error && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)}

        {d && tab === 'friends' &&
          (d.friends.length === 0 ? (
            <EmptyState icon={<Users className="h-6 w-6" />} title="No friends yet" body="Find players by username or SLID ID, or check the suggestions." action={<Button onClick={() => setTab('find')}>Find players</Button>} />
          ) : (
            d.friends.map((f) => (
              <Row key={f.uid} p={f} sub={f.online ? 'Online' : f.lastSeen ? `Seen ${timeAgo(f.lastSeen)}` : 'Offline'}>
                <Link href={`/messages?to=${f.username}`}>
                  <Button size="sm" variant="secondary">
                    <MessageCircle className="h-4 w-4" /> Message
                  </Button>
                </Link>
                <Button size="sm" variant="ghost" loading={busy === 'remove' + f.uid} onClick={() => confirm(`Remove ${f.username} from your friends?`) && act('remove', f.uid, 'Friend removed')} aria-label="Remove friend">
                  <UserMinus className="h-4 w-4" />
                </Button>
              </Row>
            ))
          ))}

        {d && tab === 'requests' && (
          <>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Received</h3>
            {d.incoming.length === 0 && <p className="text-sm text-muted">No pending requests.</p>}
            {d.incoming.map((r) => (
              <Row key={r.profile.uid} p={r.profile} sub={`Sent ${timeAgo(r.at)}`}>
                <Button size="sm" variant="primary" loading={busy === 'accept' + r.profile.uid} onClick={() => act('accept', r.profile.uid, `You and ${r.profile.username} are now friends`)}>
                  <Check className="h-4 w-4" /> Accept
                </Button>
                <Button size="sm" variant="ghost" onClick={() => act('decline', r.profile.uid, 'Request declined')} aria-label="Decline">
                  <X className="h-4 w-4" />
                </Button>
              </Row>
            ))}
            <h3 className="pt-4 text-xs font-semibold uppercase tracking-wider text-muted">Sent</h3>
            {d.outgoing.length === 0 && <p className="text-sm text-muted">No outgoing requests.</p>}
            {d.outgoing.map((r) => (
              <Row key={r.profile.uid} p={r.profile} sub={`Sent ${timeAgo(r.at)}`}>
                <Button size="sm" variant="ghost" onClick={() => act('cancel', r.profile.uid, 'Request cancelled')}>
                  Cancel
                </Button>
              </Row>
            ))}
          </>
        )}

        {tab === 'find' && (
          <>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Username or SLID ID (e.g. SL-7KQ2XD)" icon={<Search className="h-4 w-4" />} autoFocus aria-label="Search players" />
            {results?.length === 0 && <p className="py-4 text-center text-sm text-muted">No players found.</p>}
            {results?.map((p) => (
              <Row key={p.uid} p={p} sub={p.slidId}>
                <Button size="sm" variant="primary" loading={busy === 'request' + p.username} onClick={() => act('request', p.username, 'Friend request sent')}>
                  <UserPlus className="h-4 w-4" /> Add
                </Button>
              </Row>
            ))}
            {!results && d && d.suggestions.length > 0 && (
              <>
                <h3 className="pt-3 text-xs font-semibold uppercase tracking-wider text-muted">Suggestions</h3>
                {d.suggestions.map((s) => (
                  <Row key={s.profile.uid} p={s.profile} sub={s.mutual ? `${s.mutual} mutual friend${s.mutual > 1 ? 's' : ''}` : 'New collector'}>
                    <Button size="sm" variant="secondary" loading={busy === 'request' + s.profile.username} onClick={() => act('request', s.profile.username, 'Friend request sent')}>
                      <UserPlus className="h-4 w-4" /> Add
                    </Button>
                  </Row>
                ))}
              </>
            )}
          </>
        )}

        {tab === 'blocked' &&
          (blocked === null ? (
            <Skeleton className="h-16" />
          ) : blocked.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">You haven’t blocked anyone. Blocked players can’t message you, add you or see your profile.</p>
          ) : (
            blocked.map((p) => (
              <Row key={p.uid} p={p}>
                <Button size="sm" variant="secondary" onClick={() => act('unblock', p.uid, 'Player unblocked')}>
                  Unblock
                </Button>
              </Row>
            ))
          ))}
      </div>
    </div>
  );
}

function Row({ p, sub, children }: { p: MiniProfile; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line/70 bg-card/40 p-3">
      <Link href={`/u/${p.username}`}>
        <Avatar src={p.avatar} name={p.username} size={42} online={p.online} frame={p.frame} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/u/${p.username}`} className="block truncate font-semibold hover:underline" style={{ color: p.nameColor }}>
          {p.username}
        </Link>
        <p className="truncate text-xs text-muted">
          Lv {p.level}
          {sub ? ` · ${sub}` : ''}
        </p>
      </div>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  );
}
