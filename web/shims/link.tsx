import type { AnchorHTMLAttributes } from 'react';

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string; prefetch?: boolean; replace?: boolean; scroll?: boolean };

/** Drop-in for next/link on a hash-routed static site. */
export default function Link({ href, prefetch: _p, replace: _r, scroll: _s, ...rest }: Props) {
  const external = /^(https?:|mailto:|tel:)/.test(href);
  return <a href={external ? href : '#' + (href.startsWith('/') ? href : '/' + href)} {...(external && /^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest} />;
}
