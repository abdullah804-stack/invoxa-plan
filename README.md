<div align="center">

<img src="apps/mobile/assets/brand/logo-mark-white.svg" alt="Invoxa" width="56" />

# Invoxa

**Say it. Send it. Get paid.**

Invoicing for small-business owners — on your phone, in under a minute.

[![Platform](https://img.shields.io/badge/platform-Android%20%C2%B7%20iOS%20%C2%B7%20Web-00D9B5?style=for-the-badge&labelColor=0B0B0B)](#quick-start)
[![Expo](https://img.shields.io/badge/Expo-Router-00D9B5?style=for-the-badge&labelColor=0B0B0B)](#tech-stack)
[![API](https://img.shields.io/badge/API-Fastify%20%2B%20MongoDB-00D9B5?style=for-the-badge&labelColor=0B0B0B)](#tech-stack)
[![Tests](https://img.shields.io/badge/tests-Vitest-00D9B5?style=for-the-badge&labelColor=0B0B0B)](#commands)
[![Free tier](https://img.shields.io/badge/runs%20on-free%20tiers-00D9B5?style=for-the-badge&labelColor=0B0B0B)](docs/limits.md)

</div>

<img src="docs/screenshots/hero.webp" alt="Invoxa — Say it. Send it. Get paid." width="100%" />

Invoxa is a mobile-first invoicing app for people who work for themselves: type or speak a
sentence, get an editable branded PDF invoice, share it, and track who paid and who still owes you.
Clients, projects, tracked time, expenses, estimates, credit notes, recurring invoices and a small team
all live in the same app, per business. Everything runs on free tiers.

---

## See it

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/invoices.webp" alt="Professional invoices in seconds — preview and editor" /></td>
    <td width="50%"><img src="docs/screenshots/money.webp" alt="Know who owes you instantly — Total card and the documents list" /></td>
  </tr>
  <tr>
    <td align="center"><b>Professional invoices in seconds</b><br/>A live preview of exactly what the client gets, next to the editor.</td>
    <td align="center"><b>Know who owes you, instantly</b><br/>Outstanding, billed, paid and overdue at a glance, in every currency.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/time.webp" alt="Track time, bill clients — Clients and Work" /></td>
    <td width="50%"><img src="docs/screenshots/billing.webp" alt="Get paid on time, every time — billing, reminders and settings" /></td>
  </tr>
  <tr>
    <td align="center"><b>Track time. Bill clients.</b><br/>Start a timer against a project; the hours become one invoice line.</td>
    <td align="center"><b>Get paid on time. Every time.</b><br/>Tax rates, due-date reminders and optional late fees.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/team.webp" alt="Your team, fully in control — roles and activity" /></td>
    <td width="50%"><img src="docs/screenshots/businesses.webp" alt="Many businesses, one app — business setup and appearance" /></td>
  </tr>
  <tr>
    <td align="center"><b>Your team, fully in control</b><br/>Owner, staff and viewer roles, invite codes and an activity log.</td>
    <td align="center"><b>Many businesses, one app</b><br/>Each business is its own tenant with its own brand and colours.</td>
  </tr>
</table>

> These are design screenshots of the app screens, not captures of a running build. The screens are
> covered by shared/API tests and by the TypeScript + Expo bundle builds; the visual layout has not been
> checked on a real phone. `docs/phone-checklist.md` lists what to tap.

## What it does

**Home**

- A dashboard built from your real data: outstanding, billed, paid and overdue, with a
  collected-percentage bar.
- A next-action card: overdue reminders first, then invoices due soon, then unsent drafts.
- Recent invoices as full-width cards (client, status, amount, due-date line, item summary,
  one quick action). Three or more become a snapping carousel.
- "This month": paid this month against last month, invoices sent, and an optional monthly goal.
- Top clients by what they still owe (or have paid), up to four, laid out to fit the row.
- Quick actions: New invoice, Describe it (AI), Add expense, Track time.

**Accounts**

- Email and password, or **Continue with Google** (one button: signs in an existing account,
  or creates one with its first business).
- Account deletion that removes everything the account solely owns.

**Invoicing**

- Type or **speak** a sentence and get an editable draft. AI is optional: set `GEMINI_API_KEY`,
  `GROQ_API_KEY` or `DEEPSEEK_API_KEY` on the API. Daily use is capped per user (`AI_DAILY_LIMIT`).
- Editable, branded PDF invoices with a live preview of exactly what the client receives.
- Estimates and credit notes alongside invoices, each with its own numbering series.
- Per-line discounts, saved items, document discounts and three tax modes.
- Issue, record a payment, mark paid, undo, void (owners), duplicate, delete drafts, apply credit.
- Receipt PDF, client statement PDF, and a QR code for the payment link on the document.

**Money**

- Outstanding, billed, paid, overdue and collected — per currency, never mixed.
- Tax presets as one-tap chips in the editor.
- Due-date reminders as local notifications, plus an optional late fee.
- Reminder message sheet that hands off to WhatsApp, email or the share sheet.
- Reports: cash flow, aging buckets, sales by client and a tax summary; CSV export.

**Work**

- Clients and the client book, with archived clients and per-client statements.
- Projects, tracked time and one-click billing of unbilled hours into a draft.
- Expenses by category and month, with receipt photos kept on the phone.
- Recurring invoices (weekly, monthly, yearly), pausable and resumable.

**Business & team**

- Several businesses per account, each with its own clients, documents and brand.
- Owner / staff / viewer roles enforced on every API route and hidden in the app.
- 8-character, hashed, one-use, 7-day invite codes; activity feed per business.
- Offline drafts saved in a queue and synced when the phone is back online, with conflict review.
- Light/dark/system theme, four accent colours, app lock and biometrics.

## Tech stack

| Layer      | Choice                                                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile     | Expo + Expo Router (Android, iOS, web), TypeScript, SecureStore, expo-notifications, PDFs                                                                                                                           |
| API        | Fastify, Mongoose/MongoDB, Zod-validated routes, JWT                                                                                                                                                                |
| Shared     | `@invoxa/shared` — Zod schemas, totals, status derivation, numbering, PDF/HTML renderers                                                                                                                            |
| AI         | Gemini, Groq or DeepSeek (whichever has a key; each backs up the others) for drafting, refining, writing, reminders and "Ask"; Gemini for receipt scans; Gemini with Groq Whisper as backup for voice. All optional |
| Tests      | Vitest (shared + API with in-memory MongoDB, mobile unit tests)                                                                                                                                                     |
| Everything | One npm-workspaces monorepo, free tiers only — see `docs/limits.md`                                                                                                                                                 |

## Quick start

```bash
git clone https://github.com/abdullah804-stack/invoxa-plan.git
cd invoxa-plan
npm install                                            # install all workspaces

cp apps/api/.env.example apps/api/.env                  # JWT_SECRET: 32+ characters
# Only to use a local API from a native build:
# cp apps/mobile/.env.example apps/mobile/.env           # EXPO_PUBLIC_API_URL

npm run hooks                                           # gitleaks + typecheck before commit
npm run build:shared                                    # packages/shared must exist first

npm run dev:api                                         # Fastify on :4000
npm run dev:mobile                                      # Expo — press a / i / w
```

- **API address.** Phones and release builds always use the deployed API
  (`https://invoxa-api-t3yj.onrender.com/api/v1`); a release build refuses to start if the address is
  `http`, `localhost` or `127.0.0.1`. Only the web build in development falls back to
  `http://localhost:4000/api/v1`. To point a phone at your own laptop, set `EXPO_PUBLIC_API_URL`
  in `apps/mobile/.env` (an Android emulator reaches the laptop at `http://10.0.2.2:4000/api/v1`; a
  real phone needs the laptop's LAN address, added to `CORS_ORIGINS`).
- **Server check.** The More tab's bottom line shows the build type and the server it is talking to.
- Requires **Node 22.13+** (Expo 58, React Native 0.88 and Metro need it).
- The API refuses to start without a `JWT_SECRET` of 32+ characters. Never commit real values.
- Sign up → three-step brand setup: business details, colour and logo, then a live preview.

### Build an Android APK

```bash
npm install
npm run build:preview     # EAS preview profile -> installable APK
```

- Build from a clean checkout of `main` (`git pull`, then `npm install`).
- `@invoxa/shared` is compiled on the build server automatically (`eas-build-post-install`),
  because `packages/shared/dist` is not committed.
- `eas.json` pins Node 22.14.0 and sets `EXPO_PUBLIC_API_URL` for `preview` and `production`.
- If a build fails, open it on expo.dev and read the **Bundle JavaScript** phase: the real error is in
  the lines above "exited with non-zero code".

The free tier queues preview builds, so expect a wait before the build starts.

## Google sign-in setup

"Continue with Google" runs on the API (authorisation-code flow), so the client secret never reaches
the phone. It works once all three settings exist on the API host; until then the button says the
server has not set up Google sign-in.

| Variable               | Value                                                                |
| ---------------------- | -------------------------------------------------------------------- |
| `PUBLIC_API_URL`       | The API's public origin, e.g. `https://invoxa-api-t3yj.onrender.com` |
| `GOOGLE_CLIENT_ID`     | OAuth client (type: Web application) from Google Cloud Console       |
| `GOOGLE_CLIENT_SECRET` | The same client's secret                                             |

On Render, `PUBLIC_API_URL` is filled in from `RENDER_EXTERNAL_URL` when it is left blank.

In Google Cloud Console add this **Authorised redirect URI**, exactly:
`<PUBLIC_API_URL>/api/v1/auth/google/callback`. While the OAuth consent screen is in _Testing_, add
every account that will sign in as a test user.

Flow: app opens `/auth/google/start` in the browser → Google → API callback → back to the app at
`invoxa://auth?token=...`. Only the app's own scheme, Expo Go and trusted web origins are accepted as
return addresses (no open redirect).

## Commands

```bash
npm install          # install workspaces
npm run typecheck    # build shared, then typecheck every workspace
npm run lint         # ESLint
npm run format       # Prettier (format:check in CI)
npm test             # shared + API suites (in-memory MongoDB, data under .tmp-test/)
npm run dev:api      # Fastify API on PORT (default 4000)
npm run dev:mobile   # Expo app (Expo Go or a dev build)
npm run build:web    # Expo web export (used by Netlify)
```

## Project layout

| Path              | Contents                                                             |
| ----------------- | -------------------------------------------------------------------- |
| `apps/mobile`     | Expo app, Expo Router screens, local database, PDF and notifications |
| `apps/api`        | Fastify server, Mongoose models, routes, AI pipeline, scheduled job  |
| `packages/shared` | Zod schemas, totals, status, numbering, PDF renderers, labels        |
| `docs`            | Limits, decisions, progress, features, release runbook, screenshots  |

## Docs

| Page                                                 | What it answers                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| [`docs/progress.md`](docs/progress.md)               | What was built, milestone by milestone                             |
| [`docs/features.md`](docs/features.md)               | The twelve features added after week 16 and how far each is tested |
| [`docs/decisions.md`](docs/decisions.md)             | Why the design is what it is                                       |
| [`docs/limits.md`](docs/limits.md)                   | Verified free-tier limits for every service                        |
| [`docs/hardening.md`](docs/hardening.md)             | Security and robustness choices                                    |
| [`docs/release.md`](docs/release.md)                 | Render, Netlify, EAS and store runbook                             |
| [`docs/phone-checklist.md`](docs/phone-checklist.md) | What to tap on a real device                                       |
| [`docs/dev-builds.md`](docs/dev-builds.md)           | Building and installing a dev client                               |
| [`docs/privacy-policy.md`](docs/privacy-policy.md)   | Privacy policy text                                                |
| [`docs/store-listing.md`](docs/store-listing.md)     | Store listing text and data-safety answers                         |

## API

Base path `/api/v1`. Every route except `register`, `login` and `health` needs
`Authorization: Bearer <jwt>`; business routes read `X-Business-Id` (the first business if absent) and
`X-Timezone`. Errors are always `{ "error": { "code", "message", "details": [] } }`, and a record in
another business returns 404, never 403.

<details>
<summary><b>Endpoints</b></summary>

| Area       | Endpoints                                                                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health     | `GET /api/v1/health` (no auth, no database call)                                                                                                                                                                       |
| Auth       | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `DELETE /auth/me`                                                                                                                                           |
| Google     | `GET /auth/google/start?redirect=...` (redirects to Google), `GET /auth/google/callback` (signs the session and returns to the app with `?token=`)                                                                     |
| Profile    | `GET /profile`, `PUT /profile`, `PUT`/`DELETE /profile/logo`, `PUT`/`DELETE /profile/signature`, `GET /brand-assets/:id`                                                                                               |
| Clients    | `GET`/`POST /clients`, `GET`/`PUT`/`DELETE /clients/:id` (detail read includes billed, paid and outstanding per currency)                                                                                              |
| Documents  | `GET`/`POST /invoices`, `GET`/`PUT`/`DELETE /invoices/:id`, plus `/issue`, `/payments`, `/status`, `/duplicate`, `/convert`, `/apply-credit`                                                                           |
| Reports    | `GET /reports/summary`, `GET /reports/expenses`, `GET /reports/cash-flow`, `GET /reports/aging`, `GET /reports/by-client`, `GET /reports/tax`, `GET /reports/export/documents.csv`, `GET /reports/export/expenses.csv` |
| AI         | `POST /ai/draft` (a sentence in, a validated draft out; no document written), `POST /ai/scan-receipt` (photo in, fields out, image discarded)                                                                          |
| AI (more)  | `POST /ai/transcribe`, `POST /ai/refine`, `POST /ai/write`, `POST /ai/reminder`, `POST /ask`                                                                                                                           |
| Sync       | `POST /sync/invoices` (offline drafts), `GET /price-memory`                                                                                                                                                            |
| Reminders  | `GET /reminders` (overdue and due-soon sent invoices inside the business warning window)                                                                                                                               |
| Recurring  | `GET`/`POST /recurring`, `GET`/`PUT`/`DELETE /recurring/:id`, `POST /recurring/run` (idempotent; job secret or a signed-in user)                                                                                       |
| Projects   | `GET`/`POST /projects`, `GET`/`PUT`/`DELETE /projects/:id`, `POST /projects/:id/bill`                                                                                                                                  |
| Time       | `GET`/`POST /time-entries`, `PUT`/`DELETE /time-entries/:id` (unbilled only), `GET /timer`, `POST /timer/start`, `POST /timer/stop`, `DELETE /timer`                                                                   |
| Expenses   | `GET`/`POST /expenses`, `GET`/`PUT`/`DELETE /expenses/:id` (a billable one can go on a draft, once)                                                                                                                    |
| Extras     | `GET`/`POST /saved-items`, `DELETE /saved-items/:id`                                                                                                                                                                   |
| Businesses | `GET`/`POST /businesses` (each is its own tenant; creating one makes you its owner)                                                                                                                                    |
| Team       | `GET /members`, `PUT`/`DELETE /members/:id`, `POST /members/leave`, `POST /members/transfer-ownership`                                                                                                                 |
| Invites    | `POST /invites`, `DELETE /invites/:id`, `POST /invites/accept` (8 characters, hashed, one use, 7 days)                                                                                                                 |
| Activity   | `GET /activity` (newest first, keyset paged, newest 250 per business; owners and staff)                                                                                                                                |
| Backup     | `GET /backup`, `POST /backup/preview`, `POST /backup/restore` (validated, merged by `clientUuid`; owner only)                                                                                                          |

</details>

<details>
<summary><b>Daily recurring job</b></summary>

`.github/workflows/daily-recurring.yml` runs at 06:23 UTC (and on demand from the Actions tab) and
calls `POST /recurring/run` with the job secret, so recurring drafts appear even when nobody opens
the app. Add two repository secrets under Settings → Secrets and variables → Actions:

- `API_URL` — the deployed API base, e.g. `https://invoxa-api.onrender.com` (with or without `/api/v1`).
- `JOB_SECRET` — the same value as the API's `JOB_SECRET`.

Until both exist the run skips with a warning instead of failing. GitHub can delay or drop a scheduled
run, so the endpoint stays idempotent and the app calls it on open as well; a workflow is also disabled
after 60 days without repository activity.

</details>

## Rules this codebase follows

- Money is an integer count of minor units; never floating point.
- Only draft, sent, paid and void are stored; overdue, partial and expired are derived.
- Numbers are assigned only on issue, from separate `INV-`, `EST-` and `CN-` series.
- Issued documents are voided, never deleted.
- Everything is business-scoped; every query filters by business after a membership check.
- A business always keeps at least one owner.
- No secrets in the repository: only `.env.example` with placeholders.
- No paid services. See `docs/limits.md` for the verified free-tier limits.

**Security:** rate limits on every route, hashed one-use invite codes, Zod validation on every
route, MongoDB operator stripping, and auth headers redacted in logs — detail in
[`docs/hardening.md`](docs/hardening.md).

## Deployment notes

- **Render free plan sleeps** after ~15 minutes without traffic, so the first request after a break
  can take 30-60 seconds. Ping `/api/v1/health` every 5 minutes (any uptime monitor) or use a paid
  plan to avoid it. Keep the API and MongoDB in nearby regions.
- **Environment (API):** `MONGODB_URI`, `JWT_SECRET` (32+ chars), `JOB_SECRET`, `CORS_ORIGINS`,
  `PUBLIC_API_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and optionally `GEMINI_API_KEY`,
  `GROQ_API_KEY` (`GROQ_WHISPER_MODEL` for voice), `DEEPSEEK_API_KEY`, `AI_PROVIDER`, and
  `AI_DAILY_LIMIT` (default 30).
- **Common errors**
  - _Browser opens `localhost` after Continue with Google_ → the installed APK is old or was built
    before the API-address fix; rebuild from current `main` and check the More tab shows the Render
    host.
  - _`Unable to resolve "@invoxa/shared"` on EAS_ → `packages/shared` was not built; use current
    `main`.
  - _Render build `TS2339 ... does not exist on type 'ApiConfig'`_ → a new config field is missing in
    `apps/api/src/config.ts`.
  - _`Components based on VirtualizedList must be wrapped with Animated.createAnimatedComponent`_ →
    a list driven by `Animated.event` must use `Animated.createAnimatedComponent(FlatList)`.

## Release

The release artifacts live in the repository, but nothing here is deployed:

- `render.yaml` is a Render Blueprint for the API (health check `/api/v1/health`; secrets are entered
  in the dashboard, never committed).
- `netlify.toml` plus `npm run build:web` build and serve the Expo web export.
- `apps/mobile/eas.json` holds the development, preview and production profiles; `app.json` is at
  version `1.0.0` with build number 1.
- `docs/release.md` is the runbook and lists every account, secret and authorization still needed.

---

<div align="center">

Built in 16 weeks, one milestone at a time — see [`docs/progress.md`](docs/progress.md).

</div>
