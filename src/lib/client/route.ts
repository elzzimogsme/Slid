/**
 * Hash router core. The whole site is one static HTML file, so routes live after the "#" (e.g. #/market/search?sort=newest).
 * That works on any static host without server rewrites.
 */
import { useSyncExternalStore } from 'react';

export interface Loc {
  path: string;
  search: string;
}

let last: Loc = { path: '/', search: '' };
function read(): Loc {
  const h = typeof location === 'undefined' ? '' : location.hash.slice(1);
  const q = h.indexOf('?');
  const path = (q < 0 ? h : h.slice(0, q)) || '/';
  const search = q < 0 ? '' : h.slice(q);
  if (last.path !== path || last.search !== search) last = { path, search };
  return last;
}

export function subscribe(fn: () => void) {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
}
export const useLocation = () => useSyncExternalStore(subscribe, read, read);

/** Current "?a=b" query of the route (replaces window.location.search). */
export const routeSearch = () => read().search;

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (/^(https?:|mailto:|tel:)/.test(to)) {
    window.location.href = to;
    return;
  }
  const target = '#' + (to.startsWith('/') ? to : '/' + to);
  if (opts.replace) {
    const u = new URL(window.location.href);
    u.hash = target;
    window.history.replaceState(null, '', u.toString());
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else window.location.hash = target;
}
