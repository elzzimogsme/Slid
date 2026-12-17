import Link from 'next/link';
import { PackageX } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-card">
        <PackageX className="h-8 w-8 text-muted" />
      </div>
      <h1 className="mt-5 text-3xl font-extrabold">Nothing in this pack</h1>
      <p className="mt-2 text-soft">The page you’re looking for doesn’t exist or was moved.</p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className="rounded-xl bg-lime px-4 py-2.5 text-sm font-bold text-ink">
          Go home
        </Link>
        <Link href="/packs" className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold">
          Browse packs
        </Link>
      </div>
    </div>
  );
}
