# slid

slid is a free digital-collectibles game. Players open packs with published odds, build a collection, finish
quests, trade and chat with friends, and post to a community feed. Everything runs on a free virtual currency,
**Slid Coins**. Coins have no cash value: they can't be bought, redeemed or cashed out.

## Architecture in one picture

```
 Browser                                   Google
 ┌─────────────────────────┐   POST text/plain    ┌──────────────────────────────┐
 │ dist/index.html         │ ───────────────────▶ │ Apps Script web app (gas/)   │
 │ (HTML + CSS + JS only)  │   { path, body,      │  • verifies the Firebase ID  │
 │                         │     token }          │    token on EVERY request    │
 │ Firebase Auth (Google + │ ◀─────────────────── │  • all game logic, odds,     │
 │ SMS MFA), read-only     │   { success, data }  │    coins, market, trades     │
 │ Firestore listeners     │                      │  • the only writer to        │
 └──────────┬──────────────┘                      │    Firestore / Storage meta  │
            │ realtime reads (Security Rules)     └──────────────┬───────────────┘
            ▼                                                    ▼
        Firestore  ◀──────── REST + service account ─────────────┘
```

- **The website is static**: one `dist/index.html` with all HTML, CSS and JavaScript inlined (images are separate
  files). It contains **no secrets** – only public Firebase web config and the backend URL.
- **The backend is Google Apps Script**, kept in this repo and built from the same TypeScript the tests run:
  `src/lib/server` + `src/app/api` (the endpoints) + `gas/src` (adapters) → `gas/dist/Code.js`.
- **Firebase Auth** handles Google sign-in and mandatory SMS MFA. **Firestore** is the database. The browser can
  only *read* a few things (its own profile, notifications, conversations, the public global-opens feed); every write
  goes through the Apps Script backend.

### "Encrypted and protected"? – the honest version

Nothing shipped to a browser can be truly encrypted or hidden: anyone can open DevTools, so obfuscating or
"encrypting" the HTML/JS would only be theatre (and breaks debugging). Protection here comes from **where the
logic and secrets live**:

| In the page (public by design) | In Apps Script (private) |
|---|---|
| Firebase web config, backend URL | Service-account key, feature flags (Script Properties) |
| UI code | Odds, rolls, coin balances, ownership, market, trades, admin checks |
| The user's own ID token | ID-token verification (RS256 signature, audience, issuer, expiry, revocation, MFA claim) |

A user can read every line of the page and still cannot change a balance, an odds table, or another player's data.

## Contents

1. [Quick start (local, offline)](#quick-start-local-offline)
2. [Deploy for real](#deploy-for-real)
3. [Admins](#admins)
4. [Legal feature flag: player-to-player transfers](#legal-feature-flag-player-to-player-transfers)
5. [Tests](#tests)
6. [Apps Script specifics (limits, latency, randomness)](#apps-script-specifics)
7. [Security model](#security-model)
8. [Migrating from the Sheets backend](#migrating-from-the-sheets-backend)
9. [Troubleshooting](#troubleshooting)
10. [Known limitations](#known-limitations)

## Features

- **Packs.** Search, categories, sorting. Each pack page shows every item with its exact odds and roll range, and
  offers x1/x2/x5/x10 opens plus a free demo. Two packs ship: **1% Lambo** (original odds, unchanged) and **PS5 Pro**
  (100 coins, 24 items).
- **Global opens.** A real-time feed of everyone's pulls (left rail on desktop, ticker on mobile). Players can hide themselves.
- **Inventory**, **progression** (daily streaks, quests, achievements, XP, levels, leaderboards), **social** (profiles,
  friends, real-time messages, notifications, community feed), **marketplace**, **trades**, **account security**,
  an **admin dashboard** and draft **legal pages**.

## Quick start (local, offline)

Needs Node 22+, Java (for the Firebase emulators) and `curl`.

```bash
npm install
cp .env.example .env.local        # then fill it in as shown below
```

Local values for `.env.local` (emulators; no real Firebase project needed):

```bash
VITE_FIREBASE_API_KEY=demo-api-key
VITE_FIREBASE_AUTH_DOMAIN=demo-slid.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-slid
VITE_FIREBASE_STORAGE_BUCKET=demo-slid.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=1
VITE_FIREBASE_APP_ID=1:1:web:1
VITE_USE_FIREBASE_EMULATORS=true
VITE_API_URL=http://127.0.0.1:8787
```

Then run three processes:

```bash
npm run emulators          # Firebase Auth / Firestore / Storage emulators
```
```bash
npm run build:gas && npm run dev:api   # the REAL backend bundle (gas/dist/Code.js) served locally
```
```bash
npm run dev                # the site, http://localhost:5173
```

`dev:api` loads the exact file you would paste into Apps Script into a bare V8 context with only Apps Script's
globals, with `UrlFetchApp` implemented as a synchronous HTTP call. In emulator mode the Auth emulator never sends
SMS – codes appear in the emulator UI (http://127.0.0.1:4000/auth) and logs.

## Deploy for real

### 1. Firebase

SMS multi-factor needs **Firebase Authentication with Identity Platform** (Blaze plan; SMS is billed per message).

1. Create a project at https://console.firebase.google.com, add a **Web app**, and keep its config.
2. Authentication → Settings → *Upgrade to Firebase Authentication with Identity Platform*.
3. Authentication → Sign-in method → enable **Google** (set a support email).
4. Authentication → Sign-in method → *Advanced* → enable **SMS Multi-factor Authentication**.
5. Recommended: Authentication → Settings → *SMS region policy* → allow only the countries you serve (limits SMS pumping fraud).
6. Authentication → Settings → *Authorized domains* → add the domain that will serve `index.html`
   (e.g. `youruser.github.io`). Google sign-in and reCAPTCHA won't work on an unlisted domain.
7. Create Firestore (production mode) and enable Storage, then deploy rules and indexes:
   ```bash
   npx firebase deploy --only firestore:rules,firestore:indexes,storage --project your-project-id
   ```
8. Project settings → Service accounts → *Generate new private key* (used in step 2 below; delete the file afterwards).
9. Test phone numbers (Authentication → Phone) are for development projects only – never production.

### 2. Backend (Apps Script)

```bash
npm run build:gas          # writes gas/dist/Code.js + appsscript.json
```

Either **paste** the two files into a new Apps Script project (Code.js → `Code.gs`; Project Settings → *Show
"appsscript.json"* and paste that), or use [clasp](https://github.com/google/clasp):

```bash
npx clasp login
cp .clasp.json.example .clasp.json     # put your scriptId in it
npx clasp push
```

Then in the Apps Script editor:

1. **Project Settings → Script properties:** add the properties listed in `gas/script-properties.example`
   (`FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_SERVICE_ACCOUNT`, `SLID_ENABLE_P2P_TRANSFERS=false`).
2. **Run `installTriggers`** once (authorise when asked): it creates the hourly trigger that expires stale trade offers
   and marketplace offers (and sends "expiring soon" reminders). Re-run it after updating the code.
3. **Run `installIndexes`** once: it creates the database indexes from `firestore.indexes.json` (the same thing as
   `firebase deploy --only firestore:indexes`, without the CLI). The Execution log lists what it created; builds take a
   few minutes. If it says the service account is not allowed, add the role *Cloud Datastore Index Admin* to that
   account in Google Cloud console → IAM and run it again. Re-running is harmless.
4. **Deploy → New deployment → Web app**, *Execute as: Me*, *Who has access: Anyone*. Copy the `/exec` URL.
   (Anyone must be able to *call* it; every request is authenticated by the Firebase ID token it carries.)
5. After changing code, **Deploy → Manage deployments → Edit → New version**; the `/exec` URL stays the same.
6. **New or changed packs:** the database is only filled automatically while it is empty, so packs added to
   `src/lib/catalog.ts` later need a sync. Run **`previewPackSync`** to see what differs (it writes nothing), then
   **`runPackSync`** to apply it. Missing packs are added; odds or price changes become a new pack version; collectibles are
   never removed. Running it again is harmless. Admins can do the same from *Admin → Packs & odds → Sync with code*.

### 3. Site

Put the Firebase web config and the `/exec` URL in `.env.local` (see `.env.example`), then:

```bash
npm run build              # → dist/index.html (+ images)
```

Host `dist/` anywhere static: GitHub Pages (a manual *Deploy site* workflow is included – set the `VITE_*` repository
variables and Pages source = GitHub Actions), Netlify, Cloudflare Pages, Firebase Hosting, S3… Routing uses the URL
hash (`#/market`), so no server rewrites are needed. Add the final domain to Firebase *Authorized domains*.

## Admins

Admin rights are a Firebase custom claim; no web endpoint can grant them. From a trusted machine with a service
account (`FIREBASE_SERVICE_ACCOUNT_BASE64` or the individual fields in your shell – *not* in the site):

```bash
npm run set-admin -- player@example.com
npm run set-admin -- <uid> --remove
```

The user gets the claim on their next sign-in. Admins must also have completed SMS MFA. Every admin action is written
to `adminAuditLogs`.

## Legal feature flag: player-to-player transfers

Marketplace purchases and direct trades move items and coins between players, which raises legal questions that vary
by country. They are behind **`SLID_ENABLE_P2P_TRANSFERS`**:

- **Off (default):** players can browse the marketplace, create listings, use favourites/wishlists/saved searches, and
  build trades in a sandbox that never moves anything. Buy/send/accept endpoints return `feature_disabled`.
- **On:** only when the Script Property is exactly `true`, set by an operator in the Apps Script editor after legal
  review. It can't be changed from the admin dashboard or any API, and nothing automated enables it.

## Tests

```bash
npm test                    # unit tests + the bare-runtime simulation (needs the emulators for the latter)
npm run test:integration    # starts the emulators, then runs everything
npm run typecheck
```

What they prove:

- **Unit:** odds/catalog/rules, and production ID-token verification (valid RS256 accepted; tampered payload, wrong key,
  unsigned token, wrong audience/issuer, expiry, revocation all rejected).
- **Integration (31):** the real server modules on the Apps Script adapters against the Firebase emulators – coins,
  idempotency, parallel-open race, market, trades, social, admin, the feature flag.
- **`gas/test/sim.test.ts`:** the **built** `gas/dist/Code.js` runs inside a bare V8 context with only Apps Script's
  globals (no Buffer, URL, fetch, timers…), proving `doPost` completes synchronously and nothing needs Node.

## Apps Script specifics

- **Latency.** Each request costs several Firestore REST round-trips; expect roughly 0.5–2 s per call, more on a cold
  start. The site caches signed-out reads briefly. Real-time features (global opens, messages, unread counts) use
  Firestore listeners directly, so they stay instant.
- **Quotas.** Consumer accounts have daily limits on URL-fetch calls and execution time, and ~30 concurrent executions.
  A Google Workspace account has much higher limits. Heavy launches may need a different host for the same code.
- **How the existing server code runs there.** `gas/build.mjs` bundles `src/lib/server` and `src/app/api` into one file
  and swaps the Node/Admin-SDK pieces for adapters in `gas/src`: a Firestore REST client (with real server-side
  transactions retried on contention), Identity Toolkit/Storage REST calls, RS256 verification, and a synchronous
  `Promise` (Apps Script has no event loop, and `UrlFetchApp` is synchronous).
- **Randomness.** Pack rolls use rejection sampling over bytes from `Utilities.getUuid()`. Apps Script documents no
  CSPRNG; `getUuid()` is a v4 UUID that Google's runtime builds from Java's `SecureRandom`, but that is not a published
  guarantee. If you need a documented guarantee, move rolls to a host with one.
- **No IP or headers.** Apps Script web apps can't see headers or IPs. The page sends its User-Agent and a random
  per-browser id in the request body; "login activity" therefore has no IP prefix, and signed-out demo rolls are
  rate-limited per browser id (which a determined user can rotate – demo rolls award nothing).
- **Secrets** live only in Script Properties (and CacheService for a short-lived Google access token). Nothing secret is
  ever written to Sheets.

## Security model

- **ID tokens** are verified on every call: RS256 signature against Google's keys, audience, issuer, expiry, and
  revocation (so "sign out everywhere" and suspensions apply immediately). The backend requires the `google.com`
  provider **and** a completed phone second factor, then checks account status.
- **Browser is untrusted.** Balances, ownership, rarity, prices, outcomes, timestamps and admin status are decided
  server-side. Firestore Security Rules make the browser read-only for everything sensitive.
- **Writes are transactional;** idempotency keys (`requestId`) make retries safe; rate limits live in Firestore.
- **Moderation.** A server-side filter blocks real-money, crypto, contact-detail and link spam.
- **Privacy.** Other players never see emails or phone numbers (phone numbers live only in Firebase Auth).
- **No fake auth.** If Firebase config is missing the page shows a setup error; a rejected SMS is shown as rejected.

## Migrating from the Sheets backend

The original backend stored users, coins and session tokens in Sheets.

1. In the OLD spreadsheet's Apps Script, add `gas/legacy/ExportLegacyPlayers.gs` and run `exportLegacyUsers()`
   (writes `legacy-users.json` to Drive: Google `sub`, coins, items – no emails or usernames).
2. Dry-run, then import (needs service-account credentials in your shell):
   ```bash
   node scripts/import-legacy.mjs legacy-users.json --dry-run
   node scripts/import-legacy.mjs legacy-users.json
   ```
3. Run `purgeLegacySessions()` to wipe the old session tokens.
4. Players claim automatically when they sign in with the same Google account and create their profile.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "The slid backend is not configured" | Set `VITE_API_URL` and rebuild. |
| Every call fails with a network error | The web app must be deployed with *Who has access: Anyone*; re-deploy a new version after code changes. |
| `server_not_configured` | A Script Property is missing – compare with `gas/script-properties.example`. |
| `invalid_token` on every call | `FIREBASE_PROJECT_ID` doesn't match the web config's project. |
| `auth/unauthorized-domain` | Add the site's domain to Firebase *Authorized domains*. |
| `auth/operation-not-allowed` sending a code | Enable SMS MFA and upgrade to Identity Platform. |
| `mfa_required` | The account hasn't finished phone enrolment; sign in again and complete it. |
| Firestore "requires an index", or marketplace pages show "Something went wrong on our side" | Run `installIndexes` in the Apps Script editor (or `npx firebase deploy --only firestore:indexes`). |
| Slow first request | Apps Script cold start; later calls are faster. |

## Known limitations

- **Real SMS and the real Google OAuth popup are unverified.** Everything was exercised end-to-end only against the Firebase
  emulators (which don't send texts); the Apps Script bundle was exercised in a faithful simulation, **not on Google's
  runtime**. Do a real-phone, real-project pass before launch.
- **Marketplace search** filters in memory over the 500 most recent active listings; add a search index before scale.
- **Image licensing.** See `docs/CREDITS.md`; game box art from Wikipedia's non-free media needs review before launch.
- **Legal pages are drafts** and need review by a lawyer for your jurisdictions.
- **Pack art.** The 1% Lambo pack art is a placeholder.
