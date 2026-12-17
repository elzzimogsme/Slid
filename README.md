# slid

slid is a free digital-collectibles game. Players open packs with published odds, build a
collection, finish quests, trade and chat with friends, and post to a community feed. Everything
runs on a free virtual currency, **Slid Coins**. Coins have no cash value: they can't be bought,
redeemed or cashed out.

- **Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Framer Motion, Lucide.
- **Firebase:** Authentication (Google + mandatory SMS multi-factor), Firestore and Storage. The server talks to Firebase through the Admin SDK.
- **Tests:** Vitest. Integration tests run against the Firebase Emulator Suite.
- **Optional:** a Google Apps Script web app collects anonymised reports into Sheets. It is never authoritative.

---

## Contents

1. [Features](#features)
2. [How it's built](#how-its-built)
3. [Run it locally (emulators)](#run-it-locally-emulators)
4. [Set up Firebase for real (Google + SMS MFA)](#set-up-firebase-for-real-google--sms-mfa)
5. [Environment variables](#environment-variables)
6. [Deploy (Vercel / Replit)](#deploy)
7. [Admins](#admins)
8. [Legal feature flag: player-to-player transfers](#legal-feature-flag-player-to-player-transfers)
9. [Google Sheets reporting and migrating from the Sheets backend](#google-sheets-reporting-and-migration)
10. [Tests](#tests)
11. [Security model](#security-model)
12. [Troubleshooting](#troubleshooting)
13. [Known limitations](#known-limitations)

---

## Features

- **Packs.** The catalog has search, categories and sorting. Each pack page shows every item with its
  exact odds and roll range, and offers x1/x2/x5/x10 opens plus a free demo. The opening reel is
  cinematic, with different reveals per rarity. Two packs ship: **1% Lambo** (the original odds,
  unchanged) and **PS5 Pro** (100 coins, 24 items).
- **Global opens.** A real-time feed of everyone's pulls: a left rail on desktop and a ticker on
  mobile. Players can hide themselves from it.
- **Inventory.** Inspect collectibles with 3D tilt and flip, favorite them, track collections (undiscovered
  items show as "?"), and pick a profile showcase.
- **Progression.** Daily reward streaks, daily and weekly quests, achievements, XP and levels, cosmetic
  unlocks, and leaderboards (daily, weekly, monthly, all-time).
- **Social.**
  - Profiles: badges, reputation, showcase and privacy controls.
  - Friends: search by username or SLID ID, requests, block and report.
  - Messages: real-time, friends-only, with typing indicators, read receipts, item attachments and anti-scam warnings.
  - Notifications centre.
  - Community feed: images, likes, threaded comments, shares, follows and moderation.
- **Marketplace.** Priced in Slid Coins, with search and filters, saved searches, favorites, wishlists
  with alerts, seller reviews and reputation. Purchases are atomic and charge a 5% coin fee, which is
  removed from circulation.
- **Trades.** Both players must confirm the same version of an offer, and any change resets both
  confirmations. The exchange is atomic, offers expire after 72 hours, and completed trades can be
  disputed.
- **Account security.**
  - Google sign-in, plus an SMS code on every new sign-in.
  - Masked email and phone; changing the phone needs re-authentication.
  - Sign out everywhere, view login activity, report a compromised account.
  - Export your data or delete your account.
- **Admin dashboard.**
  - Overview, users (suspend or restrict) and the reports queue.
  - Pack and odds editor with versioning.
  - Quests, economy, market and disputes.
  - Audit log.
- **Legal drafts.** Terms, Privacy, Community Guidelines, Marketplace Rules, Trading Rules, Fairness &
  Odds (rendered from the live catalog) and Account Security. Also Support, FAQ and About pages.
- **Sound and motion.** Original synthesized sound effects with volume settings. The UI respects `prefers-reduced-motion`.
- **SEO.** Sitemap, robots, per-page metadata, a generated Open Graph image and a 404 page.

## How it's built

```
Browser (Next.js client)                       Server (Next.js route handlers)
 ├─ Firebase Auth SDK: Google + SMS MFA         ├─ verifyIdToken(token, checkRevoked)
 ├─ Firestore listeners (read-only, by Rules):  │   + requires sign_in_second_factor = phone
 │   own user doc, notifications, messages,     ├─ Firestore Admin SDK transactions:
 │   global opens                               │   coins, inventory, packs, quests, market, trades
 └─ fetch('/api/…') with the ID token  ───────▶ ├─ rate limits, idempotency keys, audit logs
                                                └─ optional reports → Apps Script → Sheets
```

- **The server is authoritative** for balances, ownership, rarity, outcomes, admin status and
  timestamps. Browser code never writes to Firestore: Security Rules deny every client write, and
  every change, typing indicators included, goes through the API.
- **Odds** are whole numbers out of 1,000,000 (`src/lib/catalog.ts`). A pack can't be saved unless
  its odds total exactly 1,000,000. Each opening draws `crypto.randomInt(1_000_000)` and maps it
  cumulatively onto the items. Openings store the roll, the pack version and an odds hash.
- **Code layout:**
  - `src/lib/server/*`: server-only business logic.
  - `src/app/api/**`: thin route handlers.
  - `src/lib/*`: shared pure logic.
  - `src/components/*`: UI.

## Run it locally (emulators)

You need Node 20+ (tested on 22). The Firebase emulators also need Java 11+.

```bash
npm install
```

```bash
cp .env.example .env.local
```

In `.env.local`, uncomment the emulator block and set:

```
NEXT_PUBLIC_FIREBASE_API_KEY=demo-api-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-slid.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-slid
NEXT_PUBLIC_FIREBASE_APP_ID=demo-app
FIREBASE_PROJECT_ID=demo-slid
```

Then start the emulators in one terminal:

```bash
npm run emulators
```

And the app in another:

```bash
npm run dev
```

Open http://localhost:3000. With emulators:

- **Google sign-in** opens the Auth emulator's account picker, where you can create a fake test account.
- **No SMS is ever sent.** The verification code appears in the emulator UI (http://localhost:4000 →
  Authentication) and in the emulator logs. The app shows a notice saying so.
- The pack catalog and default quests are seeded into Firestore automatically on first use.

Emulator mode is refused when `VERCEL_ENV=production`.

## Set up Firebase for real (Google + SMS MFA)

SMS multi-factor needs **Firebase Authentication with Identity Platform**, which requires the
Blaze (pay-as-you-go) plan. SMS messages are billed per message by Google.

1. **Create a project** at https://console.firebase.google.com, then add a **Web app** and copy its
   config into the `NEXT_PUBLIC_FIREBASE_*` variables.
2. **Upgrade Authentication:** go to Authentication → Settings and choose *Upgrade to Firebase
   Authentication with Identity Platform*.
3. **Google provider:** go to Authentication → Sign-in method and enable **Google**. Set a
   support email.
4. **SMS multi-factor:** go to Authentication → Sign-in method → *Advanced* → **SMS Multi-factor
   Authentication**, and enable it.
5. **SMS region policy (recommended):** under Authentication → Settings → *SMS region policy*, allow only the
   countries you serve. This limits SMS pumping fraud.
6. **Authorized domains:** under Authentication → Settings → *Authorized domains*, add your production
   domain, your Vercel preview domain and your Replit domain if you use one. `localhost` is there by
   default.
7. **Firestore:** create a database in production mode, then deploy the rules and indexes:
   ```bash
   npx firebase deploy --only firestore:rules,firestore:indexes,storage --project your-project-id
   ```
8. **Storage:** enable Cloud Storage. The same command deploys `storage.rules`. Post images go to
   `posts/{uid}/…`; only the owner can write, with a 5 MB limit and images only.
9. **Service account:** go to Project settings → Service accounts → *Generate new private key*.
   Base64-encode the JSON and put it in `FIREBASE_SERVICE_ACCOUNT_BASE64` on the **server only**.
   Then delete the downloaded file. Never commit it, and never prefix it with `NEXT_PUBLIC_`.
10. **Test phone numbers (development only):** under Authentication → Sign-in method → Phone → *Phone
    numbers for testing*, you can add fictional numbers with fixed codes. Use these only on
    development or staging projects, never in production.

### What sign-in looks like

1. **Google.** Sign in with Google.
2. **First time:** enter a phone number and tick the SMS consent box. A 6-digit code is sent, and
   entering it enrolls the number as your second factor.
3. **Every later sign-in:** Firebase asks for your enrolled factor and sends a code to your number,
   shown masked, e.g. •••• 42. You can resend after a countdown or use a different enrolled number.
4. **Setup still unfinished:** if you skip MFA setup, the API refuses every request with `mfa_required`
   until it's done.
5. **New players** then choose a username and avatar and accept the Terms.

If the provider rejects a send (quota, invalid number, region blocked), the UI shows Firebase's
error and never pretends a code was sent. If the Firebase config is missing, the app shows a setup
screen listing the missing variables. There is no fallback or demo login.

## Environment variables

See `.env.example` for the full list with comments.

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_*` | browser | Public web config: identifiers, not secrets. |
| `NEXT_PUBLIC_SITE_URL` | both | Canonical URLs, sitemap and Open Graph. |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | browser | Optional contact address on `/support`. |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` (or `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`) | **server only** | Admin SDK credentials. |
| `FIREBASE_STORAGE_BUCKET` | server | Optional, if it differs from the public value. |
| `CRON_SECRET` | server | Authorises `/api/cron/expire-trades`. Vercel sends it automatically. |
| `APPS_SCRIPT_URL`, `APPS_SCRIPT_SECRET` | server | Optional reporting to Sheets. |
| `SLID_ENABLE_P2P_TRANSFERS` | server | Legal feature flag. Default **off**. |

## Deploy

### Vercel

1. Import the repository and add the environment variables (Production and Preview).
2. Deploy. `vercel.json` registers a daily cron that expires old trades. Trades are also expired on
   demand when a player opens their inventory or trade list, so the daily schedule works on the Hobby
   plan.
3. Add the deployment domain to Firebase **Authorized domains**.

### Replit

1. Import the repo and add the same variables under **Secrets**.
2. Set the run command to build and start the app:
   ```bash
   npm install && npm run build && npm start
   ```
3. Add the `*.replit.app` (or custom) domain to Firebase Authorized domains.
4. Replit has no built-in cron. Call `GET /api/cron/expire-trades` with
   `Authorization: Bearer $CRON_SECRET` from any scheduler, or rely on on-demand expiry.

## Admins

Admin rights are a Firebase custom claim, and no web endpoint can grant them. From a trusted machine
with the server credentials in your environment, run:

```bash
npm run set-admin -- player@example.com
```

To remove the claim:

```bash
npm run set-admin -- <uid> --remove
```

The user is signed out and gets the claim on their next sign-in. Admins must also have completed SMS
MFA. Every admin action is written to `adminAuditLogs`.

## Legal feature flag: player-to-player transfers

Marketplace purchases and direct trades move items and coins between players. That raises legal
questions (virtual-goods trading, consumer protection, gambling-adjacent rules) that vary by
country. They are therefore behind a server flag, **`SLID_ENABLE_P2P_TRANSFERS`**:

- **Off (default).**
  - Players can browse the marketplace, create listings, and use favorites, wishlists and saved searches.
  - They can build trades and check them in a sandbox that validates ownership but never locks or moves anything.
  - The buy, send and accept endpoints return `feature_disabled`, and the UI says so.
- **On.** Only when the variable is exactly `true`, set by an operator in the server environment
  after legal review. It can't be changed from the admin dashboard or any API.

## Google Sheets reporting and migration

`apps-script/Code.gs` is now a **reporting sink only**:

1. Bind it to a Sheet and run `setup()`.
2. Add the script property `SLID_REPORT_SECRET`.
3. Deploy it as a web app.
4. Set `APPS_SCRIPT_URL` and `APPS_SCRIPT_SECRET` on the server.

Pack openings are then appended to `Report_Openings`, with no user ids, emails or tokens.

### Migrating from the Sheets backend

The original backend stored users, coins and session tokens in Sheets. To carry players over:

1. **Export.** In the old spreadsheet's Apps Script, add the new `Code.gs` and run
   `exportLegacyUsers()`. It writes `legacy-users.json` to your Drive, with each Google account id
   (`sub`), its coin balance and its items. No emails or usernames are included.
2. **Check, then import.** Do a dry run first, then the real import:
   ```bash
   node scripts/import-legacy.mjs legacy-users.json --dry-run
   ```
   ```bash
   node scripts/import-legacy.mjs legacy-users.json
   ```
3. **Clear old tokens.** Run `purgeLegacySessions()` to wipe the old session tokens.
4. **Players claim automatically.** When a player signs in with the same Google account and creates
   their profile, their balance (in place of the sign-up bonus) and their Lambo items are applied
   once. The item ids `lego`, `ride`, `rev8`, `urus`, `hur` and `rev` are unchanged.

## Tests

Unit tests cover odds totals, the exact Lambo and PS5 Pro tables, roll mapping, images, moderation,
levels, UTC periods and reputation:

```bash
npm test
```

Integration tests start the emulators and call the real route handlers:

```bash
npm run test:integration
```

They cover auth/MFA enforcement, packs and idempotency, quests, social, market, trades and admin.

Type-check:

```bash
npm run typecheck
```

Integration tests use the Auth emulator. They **do not send real SMS**. Real SMS delivery has to be
tested on a real Firebase project (see [Known limitations](#known-limitations)).

## Security model

- **ID tokens** are verified on every API call with revocation checks. The server requires the
  `google.com` provider and a completed phone second factor, and checks account status (suspended
  accounts are refused).
- **Secrets stay on the server.** The Admin SDK credentials never reach the browser. Passwords, OTP
  codes, tokens and phone numbers are never stored in Firestore or Sheets; phone numbers live only in
  Firebase Auth.
- **Writes are transactional.** Each one reads everything first, then writes. Purchases recheck the
  price; trades require matching revisions; items are locked while listed or offered.
- **Idempotency.** Pack opens, listings, purchases and trade creation take a `requestId`, so a retry
  after a network error can't double-charge.
- **Rate limits** are kept in Firestore per user and action.
- **Moderation.** A server-side filter blocks real-money, crypto, contact-detail and link spam.
  Reports include content snapshots, and moderators work from the admin queue.
- **Privacy.** Other players never see emails or phone numbers. Profile, inventory, activity,
  wishlist and live-feed visibility are user-controlled.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Firebase is not configured" screen | Set the `NEXT_PUBLIC_FIREBASE_*` variables and restart. |
| `auth/operation-not-allowed` when sending a code | Enable SMS multi-factor and upgrade to Identity Platform (steps 2 and 4). |
| `auth/unauthorized-domain` | Add the domain to Authorized domains. |
| `auth/invalid-app-credential` / reCAPTCHA errors | Check the domain is authorised, and that ad blockers aren't blocking `www.google.com/recaptcha`. |
| `auth/too-many-requests` / `auth/quota-exceeded` | Firebase throttled SMS for that number or project. Wait, or raise the quota. |
| No SMS arrives | Check the SMS region policy, the number format (E.164) and carrier filtering. Test with a real phone on a real project. |
| API returns `mfa_required` | The account hasn't finished phone enrollment. Sign in again and complete it. |
| API returns 500 with "Firebase Admin is not configured" | Server credentials are missing. See [Environment variables](#environment-variables). |
| Firestore "requires an index" | Run `npx firebase deploy --only firestore:indexes`. |

## Known limitations

- **Real SMS has not been verified.** The SMS MFA flow was built against the Firebase JS SDK and tested
  end-to-end only with the Auth emulator, which doesn't send texts. Before launch, confirm delivery
  with real phones on your Firebase project.
- **Real Google OAuth needs your project.** Only the emulator's Google flow was exercised.
- **Marketplace search** filters in memory over the 500 most recent active listings. Use a search
  index (Algolia, Typesense, or Firestore vector/full-text options) before large scale.
- **Image licensing.** See `docs/CREDITS.md`. Game box art comes from Wikipedia's non-free media and
  needs review or replacement before launch.
- **Legal pages are drafts** and need review by a lawyer for your jurisdictions.
- **Pack art.** The 1% Lambo pack art is a placeholder.
