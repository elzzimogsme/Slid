'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { multiFactor, PhoneMultiFactorGenerator, type PhoneMultiFactorInfo } from 'firebase/auth';
import { AlertTriangle, Bell, Download, Lock, LogOut, Palette, Shield, Smartphone, Trash2, User, Volume2 } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ChangePhoneDialog, ReauthDialog } from '@/components/auth/Reauth';
import { Avatar, Button, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, Toggle, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { maskPhone } from '@/lib/client/authErrors';
import { getPrefs, setPrefs, sfx, subscribePrefs, type AudioPrefs } from '@/lib/client/sound';
import { BANNERS, FRAMES, LEVEL_UNLOCKS, NAME_COLORS, levelForXp } from '@/lib/levels';

type Tab = 'profile' | 'security' | 'privacy' | 'notifications' | 'audio' | 'data';

export default function SettingsPage() {
  return (
    <RequireAuth>
      <Settings />
    </RequireAuth>
  );
}

function Settings() {
  const [tab, setTab] = useState<Tab>('profile');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (t) setTab(t);
  }, []);
  return (
    <div className="mx-auto max-w-[900px] px-4 py-8 md:px-6">
      <PageHeader title="Settings" icon={<User className="h-5 w-5" />} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'profile', label: 'Profile', icon: <Palette className="h-3.5 w-3.5" /> },
          { value: 'security', label: 'Security', icon: <Shield className="h-3.5 w-3.5" /> },
          { value: 'privacy', label: 'Privacy', icon: <Lock className="h-3.5 w-3.5" /> },
          { value: 'notifications', label: 'Notifications', icon: <Bell className="h-3.5 w-3.5" /> },
          { value: 'audio', label: 'Audio', icon: <Volume2 className="h-3.5 w-3.5" /> },
          { value: 'data', label: 'Data', icon: <Download className="h-3.5 w-3.5" /> },
        ]}
      />
      <div className="mt-6">
        {tab === 'profile' && <ProfileTab />}
        {tab === 'security' && <SecurityTab />}
        {tab === 'privacy' && <PrivacyTab />}
        {tab === 'notifications' && <NotificationsTab />}
        {tab === 'audio' && <AudioTab />}
        {tab === 'data' && <DataTab />}
      </div>
    </div>
  );
}

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line/70 bg-card/40 p-5">
      <h2 className="font-bold">{title}</h2>
      {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function useSave() {
  const { refresh } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async (patch: Record<string, unknown>, ok = 'Saved') => {
    setBusy(true);
    try {
      await api('/api/account/profile', { method: 'PATCH', body: patch });
      await refresh();
      toast.success(ok);
      return true;
    } catch (e) {
      toast.error('Could not save', errMsg(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { save, busy };
}

// ----------------------------------------------------------------------------------- Profile
function ProfileTab() {
  const { me } = useAuth();
  const p = me!.profile!;
  const { save, busy } = useSave();
  const [bio, setBio] = useState(p.bio);
  const [username, setUsername] = useState(p.username);
  const level = levelForXp(p.xp);
  const unlocked = new Set(['banner-default', 'name-default', 'frame-none', ...LEVEL_UNLOCKS.filter((u) => level >= u.level).map((u) => u.id)]);
  if (p.badges.includes('badge-legendary')) unlocked.add('banner-gilded');
  if (p.badges.includes('badge-mythic')) {
    unlocked.add('banner-ember');
    unlocked.add('name-rose');
  }
  const req = (id: string) => LEVEL_UNLOCKS.find((u) => u.id === id)?.level;
  const seeds = ['nova', 'pixel', 'bolt', 'ember', 'frost', 'onyx', 'kite', 'drift'];

  async function upload(f: File) {
    const bmp = await createImageBitmap(f);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const s = Math.min(bmp.width, bmp.height);
    c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 128, 128);
    const data = c.toDataURL('image/webp', 0.85);
    if (data.length > 60_000) return;
    await save({ avatar: data }, 'Avatar updated');
  }

  return (
    <div className="space-y-4">
      <Section title="Avatar" desc="Pick a generated avatar or upload a square image (resized to 128×128).">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar src={p.avatar} name={p.username} size={64} frame={p.frame} />
          {seeds.map((s) => (
            <button key={s} onClick={() => save({ avatar: `gen:${s}-${p.uid.slice(0, 4)}` }, 'Avatar updated')} className="rounded-full opacity-80 transition-opacity hover:opacity-100" aria-label="Use generated avatar">
              <Avatar src={`gen:${s}-${p.uid.slice(0, 4)}`} size={40} />
            </button>
          ))}
          <label className="cursor-pointer rounded-xl border border-line px-3 py-2 text-sm text-muted hover:text-white">
            Upload
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
        </div>
      </Section>
      <Section title="Username" desc="Change it once every 30 days. Your SLID ID never changes.">
        <div className="flex gap-2">
          <Input value={username} onChange={(e) => setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 18))} aria-label="Username" />
          <Button onClick={() => save({ username }, 'Username changed')} loading={busy} disabled={username === p.username || username.length < 3}>
            Save
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted">SLID ID: {p.slidId}</p>
      </Section>
      <Section title="Bio">
        <Textarea value={bio} onChange={(e) => setBio(e.target.value.slice(0, 200))} rows={3} placeholder="Tell other collectors about yourself" />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-muted">{bio.length}/200 · No links, contact details or trading-for-money offers.</span>
          <Button size="sm" onClick={() => save({ bio })} loading={busy} disabled={bio === p.bio}>
            Save bio
          </Button>
        </div>
      </Section>
      <Section title="Cosmetics" desc={`Unlocked by levelling up (you are level ${level}) and earning achievements.`}>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Banner</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(BANNERS).map(([id, b]) => (
            <button key={id} disabled={!unlocked.has(id)} onClick={() => save({ banner: id }, 'Banner updated')} className={cn('relative h-16 overflow-hidden rounded-xl border text-left', p.banner === id ? 'border-lime' : 'border-line', !unlocked.has(id) && 'opacity-40')} style={{ background: b.css }}>
              <span className="absolute bottom-1.5 left-2 text-xs font-semibold">{b.label}</span>
              {!unlocked.has(id) && <span className="absolute right-2 top-1.5 flex items-center gap-1 text-[10px]"><Lock className="h-3 w-3" />{req(id) ? `Lv ${req(id)}` : 'Achievement'}</span>}
            </button>
          ))}
        </div>
        <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muted">Name color</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(NAME_COLORS).map(([id, c]) => (
            <button key={id} disabled={!unlocked.has(id)} onClick={() => save({ nameColor: id }, 'Name color updated')} className={cn('rounded-lg border px-3 py-1.5 text-sm font-semibold', p.nameColor === c ? 'border-lime' : 'border-line', !unlocked.has(id) && 'opacity-40')} style={{ color: c }}>
              {p.username}
              {!unlocked.has(id) && <Lock className="ml-1 inline h-3 w-3" />}
            </button>
          ))}
        </div>
        <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muted">Avatar frame</p>
        <div className="flex flex-wrap gap-3">
          {Object.keys(FRAMES).map((id) => (
            <button key={id} disabled={!unlocked.has(id)} onClick={() => save({ frame: id }, 'Frame updated')} className={cn('rounded-xl border p-2', p.frame === id ? 'border-lime' : 'border-line', !unlocked.has(id) && 'opacity-40')} title={id.replace('frame-', '')}>
              <Avatar src={p.avatar} name={p.username} size={40} frame={id} />
            </button>
          ))}
        </div>
        {(p.titles?.length ?? 0) > 0 && (
          <>
            <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muted">Title</p>
            <Select value={p.title ?? ''} onChange={(e) => save({ title: e.target.value || null }, 'Title updated')}>
              <option value="">No title</option>
              {p.titles!.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </>
        )}
      </Section>
    </div>
  );
}

// ----------------------------------------------------------------------------------- Security
interface SecEvent {
  id: string;
  type: string;
  ua: string | null;
  ipPrefix: string | null;
  at: number;
}
function SecurityTab() {
  const { user, me, signOut } = useAuth();
  const toast = useToast();
  const [events, setEvents] = useState<SecEvent[] | null>(null);
  const [changePhone, setChangePhone] = useState(false);
  const [compromise, setCompromise] = useState(false);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [, force] = useState(0);
  const phone = user ? (multiFactor(user).enrolledFactors.find((f) => f.factorId === PhoneMultiFactorGenerator.FACTOR_ID) as PhoneMultiFactorInfo | undefined) : undefined;

  const load = useCallback(() => {
    api<{ events: SecEvent[] }>('/api/account/security')
      .then((d) => setEvents(d.events))
      .catch(() => setEvents([]));
  }, []);
  useEffect(load, [load]);

  async function action(a: 'revoke_sessions' | 'report_compromise') {
    setBusy(a);
    try {
      await api('/api/account/security', { method: 'POST', body: { action: a, details: details || undefined } });
      if (a === 'revoke_sessions') {
        toast.success('Signed out everywhere', 'Please sign in again on this device.');
        await signOut();
      } else {
        toast.success('Thanks — we’ve secured your account', 'All sessions were signed out and our team was notified.');
        setCompromise(false);
        await signOut();
      }
    } catch (e) {
      toast.error('Something went wrong', errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const label: Record<string, string> = { sign_in: 'Signed in', sessions_revoked: 'Signed out of all sessions', compromise_reported: 'Compromise reported', username_changed: 'Username changed', suspended: 'Account suspended' };
  return (
    <div className="space-y-4">
      <Section title="Sign-in methods" desc="slid requires Google sign-in plus a code sent to your phone on every new sign-in.">
        <div className="space-y-2">
          <div className="flex items-center gap-3 rounded-xl bg-ink/50 p-3">
            <User className="h-5 w-5 text-muted" />
            <div className="flex-1">
              <p className="text-sm font-medium">Google account</p>
              <p className="text-xs text-muted">{me?.user?.maskedEmail ?? 'Connected'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-ink/50 p-3">
            <Smartphone className="h-5 w-5 text-lime" />
            <div className="flex-1">
              <p className="text-sm font-medium">SMS verification</p>
              <p className="text-xs text-muted">{phone ? maskPhone(phone.phoneNumber) : 'Not enrolled'}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setChangePhone(true)}>
              Change number
            </Button>
          </div>
        </div>
      </Section>
      <Section title="Sessions" desc="Signs you out of slid on every device, including this one.">
        <Button variant="secondary" onClick={() => action('revoke_sessions')} loading={busy === 'revoke_sessions'}>
          <LogOut className="h-4 w-4" /> Sign out of all other sessions
        </Button>
      </Section>
      <Section title="Recent account activity" desc="Locations are approximate (network prefix only).">
        {!events ? (
          <Skeleton className="h-24" />
        ) : events.length === 0 ? (
          <p className="text-sm text-muted">No activity recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line/50 text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-medium">{label[e.type] ?? e.type}</p>
                  <p className="truncate text-xs text-muted">
                    {e.ua ? describeUa(e.ua) : 'Unknown device'}
                    {e.ipPrefix ? ` · ${e.ipPrefix}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted">{timeAgo(e.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Think your account was compromised?" desc="We’ll sign out every session immediately and flag your account for review by our team.">
        <Button variant="danger" onClick={() => setCompromise(true)}>
          <AlertTriangle className="h-4 w-4" /> Report compromised account
        </Button>
      </Section>
      <ChangePhoneDialog
        open={changePhone}
        onClose={() => setChangePhone(false)}
        onChanged={() => {
          toast.success('Verification phone updated');
          force((n) => n + 1);
        }}
      />
      <Modal open={compromise} onClose={() => setCompromise(false)} title="Report compromised account">
        <p className="text-sm text-muted">Tell us what happened (optional). After this, sign in again and review your inventory, listings and trades.</p>
        <Textarea className="mt-3" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 1000))} rows={4} />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCompromise(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => action('report_compromise')} loading={busy === 'report_compromise'}>
            Secure my account
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function describeUa(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Unknown OS';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${br} on ${os}`;
}

// ----------------------------------------------------------------------------------- Privacy
function PrivacyTab() {
  const { me } = useAuth();
  const { save } = useSave();
  const pr = { activity: 'public', liveOpens: true, showOnline: true, ...me!.profile!.privacy };
  const tri = (key: 'profile' | 'activity' | 'inventory', label: string, desc: string) => (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted">{desc}</p>
      </div>
      <Select value={pr[key]} onChange={(e) => save({ privacy: { [key]: e.target.value } }, 'Privacy updated')} aria-label={label}>
        <option value="public">Everyone</option>
        <option value="friends">Friends</option>
        <option value="private">Only me</option>
      </Select>
    </div>
  );
  return (
    <div className="space-y-4">
      <Section title="Who can see your stuff" desc="Your email and phone number are never shown to anyone.">
        <div className="divide-y divide-line/50">
          {tri('profile', 'Profile', 'Stats, showcase, bio and reviews.')}
          {tri('inventory', 'Collection', 'Your full inventory.')}
          {tri('activity', 'Activity', 'Your pulls and actions in activity feeds.')}
          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="text-sm font-medium">Wishlist</p>
              <p className="text-xs text-muted">Lets sellers see what you’re looking for.</p>
            </div>
            <Select value={pr.wishlist} onChange={(e) => save({ privacy: { wishlist: e.target.value } }, 'Privacy updated')} aria-label="Wishlist visibility">
              <option value="public">Everyone</option>
              <option value="private">Only me</option>
            </Select>
          </div>
        </div>
      </Section>
      <Section title="Live features">
        <div className="space-y-4">
          <Toggle checked={pr.liveOpens !== false} onChange={(v) => save({ privacy: { liveOpens: v } }, 'Privacy updated')} label="Show my name in Live Opens" description="When off, your openings still appear but as “Hidden player”." />
          <Toggle checked={pr.showOnline !== false} onChange={(v) => save({ privacy: { showOnline: v } }, 'Privacy updated')} label="Show when I’m online" />
        </div>
      </Section>
    </div>
  );
}

// ----------------------------------------------------------------------------------- Notifications
function NotificationsTab() {
  const toast = useToast();
  const [s, setS] = useState<Record<string, boolean> | null>(null);
  useEffect(() => {
    api<Record<string, boolean>>('/api/notifications/settings')
      .then(setS)
      .catch(() => setS({}));
  }, []);
  const set = async (k: string, v: boolean) => {
    setS((x) => ({ ...x, [k]: v }));
    try {
      setS(await api<Record<string, boolean>>('/api/notifications/settings', { method: 'PUT', body: { [k]: v } }));
    } catch (e) {
      toast.error('Could not save', errMsg(e));
    }
  };
  const rows: [string, string, string][] = [
    ['social', 'Social', 'Friend requests, follows, likes and comments.'],
    ['messages', 'Messages', 'New direct messages from friends.'],
    ['market', 'Marketplace', 'Sales, purchases, wishlist matches and favorites.'],
    ['trades', 'Trades', 'Offers, counters, completions and expirations.'],
    ['progress', 'Progress', 'Level-ups, achievements, quests and milestones.'],
    ['drops', 'Friends’ rare drops', 'When a friend pulls something Legendary or rarer.'],
  ];
  return (
    <Section title="In-app notifications" desc="Choose which notifications you receive. Security alerts are always sent.">
      {!s ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="space-y-4">
          {rows.map(([k, l, d]) => (
            <Toggle key={k} checked={s[k] !== false} onChange={(v) => set(k, v)} label={l} description={d} />
          ))}
        </div>
      )}
    </Section>
  );
}

// ----------------------------------------------------------------------------------- Audio
function AudioTab() {
  const [p, setP] = useState<AudioPrefs>(getPrefs());
  useEffect(() => subscribePrefs(setP), []);
  const slider = (k: keyof Omit<AudioPrefs, 'muted'>, label: string) => (
    <label className="flex items-center gap-4 py-2">
      <span className="w-36 text-sm">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={p[k]}
        onChange={(e) => setPrefs({ [k]: Number(e.target.value) })}
        onMouseUp={() => (k === 'sfx' ? sfx.reveal('epic') : k === 'notifications' ? sfx.notify() : sfx.click())}
        className="flex-1 accent-[#b7f532]"
        disabled={p.muted}
        aria-label={`${label} volume`}
      />
      <span className="w-10 text-right text-xs tabular-nums text-muted">{Math.round(p[k] * 100)}%</span>
    </label>
  );
  return (
    <Section title="Sound" desc="All slid sounds are generated in your browser. Settings are saved on this device.">
      <Toggle checked={!p.muted} onChange={(v) => setPrefs({ muted: !v })} label="Sound effects on" />
      <div className="mt-4">
        {slider('master', 'Master volume')}
        {slider('ui', 'Interface')}
        {slider('sfx', 'Pack openings')}
        {slider('notifications', 'Notifications')}
        {slider('music', 'Ambient music')}
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------------------- Data
function DataTab() {
  const { me, signOut } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const [reauth, setReauth] = useState(false);
  const [confirm, setConfirm] = useState('');

  async function exportData() {
    setBusy('export');
    try {
      const d = await api('/api/account/export');
      const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `slid-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast.error('Export failed', errMsg(e));
    } finally {
      setBusy(null);
    }
  }
  async function deleteAccount() {
    setBusy('delete');
    try {
      await api('/api/account', { method: 'DELETE', body: { confirm } });
      toast.success('Account deleted');
      await signOut();
      router.replace('/');
    } catch (e) {
      if ((e as { code?: string }).code === 'reauth_required') setReauth(true);
      else toast.error('Could not delete account', errMsg(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="space-y-4">
      <Section title="Download your data" desc="A JSON file with your profile, inventory, coin history, openings, listings, trades, posts and messages you sent.">
        <Button variant="secondary" onClick={exportData} loading={busy === 'export'}>
          <Download className="h-4 w-4" /> Export my data
        </Button>
      </Section>
      <Section title="Delete account" desc="Permanently deletes your profile, collection, listings and posts, and cancels open trades. This can’t be undone.">
        <Button variant="danger" onClick={() => setDel(true)}>
          <Trash2 className="h-4 w-4" /> Delete my account
        </Button>
      </Section>
      <Modal open={del} onClose={() => setDel(false)} title="Delete account">
        <p className="text-sm text-muted">
          Type <b className="text-white">{me?.profile?.username}</b> to confirm. You’ll be asked to verify with Google and SMS first.
        </p>
        <Input className="mt-3" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Confirm username" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDel(false)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={confirm !== me?.profile?.username} loading={busy === 'delete'} onClick={() => setReauth(true)}>
            Delete forever
          </Button>
        </div>
      </Modal>
      <ReauthDialog
        open={reauth}
        onClose={() => setReauth(false)}
        reason="Deleting your account requires a fresh sign-in."
        onDone={() => {
          setReauth(false);
          void deleteAccount();
        }}
      />
    </div>
  );
}
