import Link from 'next/link';
import { Flag, KeyRound, LifeBuoy, ShieldAlert } from 'lucide-react';


const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL;

const TOPICS = [
  {
    id: 'sign-in',
    icon: KeyRound,
    h: 'I can’t sign in',
    body: (
      <ul>
        <li>slid signs in with Google only. Use the same Google account you signed up with.</li>
        <li>“Unauthorized domain” means the site owner still has to add this website’s address in Firebase Authentication settings.</li>
        <li>Pop-up blocked? Allow pop-ups for slid or try again — we fall back to a full-page Google sign-in.</li>
      </ul>
    ),
  },
  {
    id: 'compromised',
    icon: ShieldAlert,
    h: 'I think my account was compromised',
    body: (
      <p>
        Secure your Google account first. Then in slid open Settings → Security, choose “Report compromised account” (this signs you out everywhere). See <Link href="/legal/account-security" className="text-sky hover:underline">Account Security</Link>.
      </p>
    ),
  },
  {
    id: 'report',
    icon: Flag,
    h: 'Report a player, scam or content',
    body: <p>Use the Report button on the profile, post, comment, message, listing or trade. Reports include a snapshot of the content so moderators can review it even if it’s deleted. For trades that already completed, open a dispute from the trade page.</p>,
  },
];

export default function SupportPage() {
  return (
    <div className="mx-auto max-w-[860px] px-4 py-10 md:px-6">
      <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted">
        <LifeBuoy className="h-4 w-4" /> Help centre
      </p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">Support</h1>
      <p className="mt-3 text-lg text-soft">
        Answers to common questions. Also see the <Link href="/faq" className="text-sky hover:underline">FAQ</Link> and <Link href="/legal/fairness" className="text-sky hover:underline">Fairness &amp; Odds</Link>.
      </p>
      <div className="legal mt-8 space-y-4">
        {TOPICS.map(({ id, icon: Icon, h, body }) => (
          <section key={id} id={id} className="scroll-mt-24 rounded-2xl border border-line bg-card/60 p-5">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
              <Icon className="h-5 w-5 text-lime" /> {h}
            </h2>
            <div className="space-y-3 text-[15px] leading-relaxed text-soft">{body}</div>
          </section>
        ))}
        <section id="contact" className="scroll-mt-24 rounded-2xl border border-sky/30 bg-sky/[0.06] p-5">
          <h2 className="mb-2 text-lg font-bold">Contact us</h2>
          {SUPPORT_EMAIL ? (
            <p className="text-[15px] text-soft">
              Email <a className="text-sky hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> from the address on your account and include your SLID ID (Settings → Profile). Never include a verification code.
            </p>
          ) : (
            <p className="text-[15px] text-soft">A support inbox hasn’t been configured for this deployment yet. Operators: set NEXT_PUBLIC_SUPPORT_EMAIL.</p>
          )}
        </section>
      </div>
    </div>
  );
}
