'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import { rebase } from './assets';
import { DEFAULT_PACKS } from '@/lib/catalog';
import type { Pack } from '@/lib/types';

/** Built-in catalog, used for presentation only when the backend can't be reached (actions still go through the API). */
export const fallbackPacks = (): Pack[] =>
  rebase(DEFAULT_PACKS.filter((p) => p.published).map((p) => ({ ...p, version: 1, opens: 0, items: p.items.map((i) => ({ ...i, variant: i.variant ?? null })) }))) as unknown as Pack[];

export function usePacks() {
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let live = true;
    api<{ packs: Pack[] }>('/api/packs', { auth: false })
      .then((d) => live && setPacks(d.packs))
      .catch(() => {
        if (!live) return;
        setOffline(true);
        setPacks(fallbackPacks());
      });
    return () => {
      live = false;
    };
  }, []);
  return { packs, offline };
}

export function usePack(id: string) {
  const [state, setState] = useState<{ pack: Pack | null; loading: boolean }>({ pack: null, loading: true });
  useEffect(() => {
    let live = true;
    setState({ pack: null, loading: true });
    api<{ pack: Pack }>(`/api/packs/${encodeURIComponent(id)}`, { auth: false })
      .then((d) => live && setState({ pack: d.pack, loading: false }))
      .catch((e: { code?: string }) => {
        if (!live) return;
        const fb = e?.code === 'pack_not_found' ? null : fallbackPacks().find((p) => p.id === id) ?? null;
        setState({ pack: fb, loading: false });
      });
    return () => {
      live = false;
    };
  }, [id]);
  return state;
}
